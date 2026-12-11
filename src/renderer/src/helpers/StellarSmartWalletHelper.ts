import { BSBigUnitAmount } from '@cityofzion/blockchain-service'
import { BSStellarConstants, type TBSStellarNetworkId } from '@cityofzion/bs-stellar'
import {
  Account,
  Address,
  BASE_FEE,
  hash,
  Keypair,
  nativeToScVal,
  Operation,
  rpc,
  scValToNative,
  StrKey,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'

import type {
  TStellarScheduledPaymentsAgreement,
  TStellarSmartWalletHelperInvokeParams,
  TStellarSmartWalletHelperOwnerParams,
} from '@shared/types/helpers'
import type { TStellarSmartWallet } from '@shared/types/store'

import { StellarScheduledPaymentsHelper } from './StellarScheduledPaymentsHelper'

type TPreparedTransaction = { xdr: string; fee: string }

// OpenZeppelin `stellar-accounts` v0.8.0 smart account and spending limit policy, published on chain by the
// Stellar ecosystem (see `stellar/smart-account-kit` demo config)
const DEPLOYMENT_BY_NETWORK_ID: Partial<
  Record<TBSStellarNetworkId, { accountWasmHash: string; spendingLimitPolicyId: string }>
> = {
  testnet: {
    accountWasmHash: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
    spendingLimitPolicyId: 'CC3CEYQAP6NPNFIYSWL5MVZRCPJZGWX4XO7WDEJOUVGO2FZX5OONYPA5',
  },
}

// Default context rule created by the constructor: the owner can authorize any call
const OWNER_RULE_ID = 0

// Context rule names are limited to 20 bytes by the contract
const SCHEDULED_PAYMENTS_RULE_NAME = 'neon-scheduled'
const TOKEN_RULE_NAME = 'neon-token'

// Rolling window of the executor spending limit (~1 day with 5s ledgers)
const SPENDING_LIMIT_PERIOD_IN_LEDGERS = 17_280

// Executor rules expire after ~1 year, so a forgotten executor key can't be used forever
const EXECUTOR_RULE_VALIDITY_IN_LEDGERS = 17_280 * 365

/**
 * Integration with OpenZeppelin smart accounts ("Smart Wallets"), controlled by a Neon Stellar account (the owner)
 * through a `Delegated` signer. Since the owner is always the transaction source, its delegated authorization is
 * given by the transaction signature (`SourceAccount` credentials), so Ledger accounts only sign the envelope.
 *
 * Automatic payments use an executor key held by Neon, allowed by context rules to call the scheduled payments
 * contract and to transfer tokens within a spending limit.
 */
export class StellarSmartWalletHelper {
  // XLM sent to the executor account to pay the fees of automatic executions
  static readonly executorStartingBalance = '2'

  static isNetworkSupported(networkId: string): boolean {
    return (
      !!DEPLOYMENT_BY_NETWORK_ID[networkId as TBSStellarNetworkId] &&
      StellarScheduledPaymentsHelper.isNetworkSupported(networkId)
    )
  }

  static #getDeploymentOrThrow(networkId: string) {
    const deployment = DEPLOYMENT_BY_NETWORK_ID[networkId as TBSStellarNetworkId]

    if (!deployment) throw new Error(`Smart wallets are not available on Stellar network ${networkId}`)

    return { ...deployment, server: StellarScheduledPaymentsHelper.getDeploymentOrThrow(networkId).server }
  }

  // The same salt for every owner makes the address deterministic: one smart wallet per Neon account and network
  static #getSalt(): Buffer {
    return hash(Buffer.from('neon-wallet:stellar-smart-wallet:v1'))
  }

  static getAddress({ networkId, ownerAddress }: TStellarSmartWalletHelperOwnerParams): string {
    const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
      new xdr.HashIdPreimageContractId({
        networkId: hash(Buffer.from(StellarScheduledPaymentsHelper.getNetworkPassphrase(networkId))),
        contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
          new xdr.ContractIdPreimageFromAddress({
            address: new Address(ownerAddress).toScAddress(),
            salt: this.#getSalt(),
          })
        ),
      })
    )

    return StrKey.encodeContract(hash(preimage.toXDR()))
  }

  static async isDeployed({ networkId, address }: { networkId: string; address: string }): Promise<boolean> {
    const { server } = this.#getDeploymentOrThrow(networkId)
    const key = xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract: new Address(address).toScAddress(),
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent(),
      })
    )
    const { entries } = await server.getLedgerEntries(key)

    return entries.length > 0
  }

  static async accountExists({ networkId, address }: { networkId: string; address: string }): Promise<boolean> {
    const { server } = this.#getDeploymentOrThrow(networkId)
    const { entries } = await server.getLedgerEntries(
      xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrAccountId() }))
    )

    return entries.length > 0
  }

  // Raw i128 balance of a SAC token held by the smart wallet
  static async getTokenBalance({
    networkId,
    address,
    tokenContractId,
  }: {
    networkId: string
    address: string
    tokenContractId: string
  }): Promise<string> {
    const { server } = this.#getDeploymentOrThrow(networkId)
    const transaction = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
      fee: BASE_FEE,
      networkPassphrase: StellarScheduledPaymentsHelper.getNetworkPassphrase(networkId),
    })
      .addOperation(
        Operation.invokeContractFunction({
          contract: tokenContractId,
          function: 'balance',
          args: [new Address(address).toScVal()],
        })
      )
      .setTimeout(30)
      .build()

    const response = await server.simulateTransaction(transaction)

    if (rpc.Api.isSimulationError(response) || !response.result) return '0'

    return BigInt(scValToNative(response.result.retval)).toString()
  }

  static async buildDeployTransaction({
    networkId,
    ownerAddress,
  }: TStellarSmartWalletHelperOwnerParams): Promise<TPreparedTransaction> {
    const { server, accountWasmHash } = this.#getDeploymentOrThrow(networkId)
    const transaction = new TransactionBuilder(await server.getAccount(ownerAddress), {
      fee: BASE_FEE,
      networkPassphrase: StellarScheduledPaymentsHelper.getNetworkPassphrase(networkId),
    })
      .addOperation(
        Operation.createCustomContract({
          address: new Address(ownerAddress),
          wasmHash: Buffer.from(accountWasmHash, 'hex'),
          salt: this.#getSalt(),
          constructorArgs: [xdr.ScVal.scvVec([this.#buildDelegatedSigner(ownerAddress)]), xdr.ScVal.scvMap([])],
        })
      )
      .setTimeout(300)
      .build()

    return this.#toPreparedTransaction(await server.prepareTransaction(transaction))
  }

  // Classic transaction: Soroban transactions can't create accounts
  static async buildCreateExecutorAccountTransaction({
    networkId,
    ownerAddress,
    executorAddress,
  }: TStellarSmartWalletHelperOwnerParams & { executorAddress: string }): Promise<TPreparedTransaction> {
    const { server } = this.#getDeploymentOrThrow(networkId)
    const transaction = new TransactionBuilder(await server.getAccount(ownerAddress), {
      fee: BASE_FEE,
      networkPassphrase: StellarScheduledPaymentsHelper.getNetworkPassphrase(networkId),
    })
      .addOperation(
        Operation.createAccount({ destination: executorAddress, startingBalance: this.executorStartingBalance })
      )
      .setTimeout(300)
      .build()

    return this.#toPreparedTransaction(transaction)
  }

  /**
   * Builds a contract call authorized by the smart wallet through its owner. Recording simulation returns the smart
   * wallet auth entry unsigned, so it's filled with the owner rule and the owner delegated authorization, then the
   * transaction is simulated again enforcing auth to get the footprint read by `__check_auth`.
   */
  static async buildOwnerInvocationTransaction({
    networkId,
    ownerAddress,
    contractId,
    method,
    args,
  }: TStellarSmartWalletHelperInvokeParams): Promise<TPreparedTransaction> {
    const smartWalletAddress = this.getAddress({ networkId, ownerAddress })

    const transaction = await this.#buildAuthorizedInvocation({
      networkId,
      sourceAddress: ownerAddress,
      smartWalletAddress,
      signerAddress: ownerAddress,
      contractId,
      method,
      args,
      getRuleIds: contexts => contexts.map(() => OWNER_RULE_ID),
    })

    return this.#toPreparedTransaction(transaction)
  }

  static buildAddScheduledPaymentsRuleInvocation({
    networkId,
    ownerAddress,
    executorAddress,
    currentLedger,
  }: TStellarSmartWalletHelperOwnerParams & { executorAddress: string; currentLedger: number }) {
    const { contract } = StellarScheduledPaymentsHelper.getDeploymentOrThrow(networkId)

    return {
      contractId: this.getAddress({ networkId, ownerAddress }),
      method: 'add_context_rule',
      args: this.#buildAddContextRuleArgs({
        targetContractId: contract.contractId(),
        name: SCHEDULED_PAYMENTS_RULE_NAME,
        executorAddress,
        validUntil: currentLedger + EXECUTOR_RULE_VALIDITY_IN_LEDGERS,
        policies: xdr.ScVal.scvMap([]),
      }),
    }
  }

  static buildAddTokenRuleInvocation({
    networkId,
    ownerAddress,
    executorAddress,
    currentLedger,
    tokenContractId,
    spendingLimit,
  }: TStellarSmartWalletHelperOwnerParams & {
    executorAddress: string
    currentLedger: number
    tokenContractId: string
    spendingLimit: string
  }) {
    const { spendingLimitPolicyId } = this.#getDeploymentOrThrow(networkId)

    return {
      contractId: this.getAddress({ networkId, ownerAddress }),
      method: 'add_context_rule',
      args: this.#buildAddContextRuleArgs({
        targetContractId: tokenContractId,
        name: TOKEN_RULE_NAME,
        executorAddress,
        validUntil: currentLedger + EXECUTOR_RULE_VALIDITY_IN_LEDGERS,
        // Struct fields are encoded as a map sorted by field name
        policies: xdr.ScVal.scvMap([
          new xdr.ScMapEntry({
            key: new Address(spendingLimitPolicyId).toScVal(),
            val: xdr.ScVal.scvMap([
              new xdr.ScMapEntry({
                key: xdr.ScVal.scvSymbol('period_ledgers'),
                val: nativeToScVal(SPENDING_LIMIT_PERIOD_IN_LEDGERS, { type: 'u32' }),
              }),
              new xdr.ScMapEntry({
                key: xdr.ScVal.scvSymbol('spending_limit'),
                val: nativeToScVal(BigInt(spendingLimit), { type: 'i128' }),
              }),
            ]),
          }),
        ]),
      }),
    }
  }

  // The policy identifies the rule by its full struct, so it's read from the smart wallet first
  static async buildSetSpendingLimitInvocation({
    networkId,
    ownerAddress,
    ruleId,
    spendingLimit,
  }: TStellarSmartWalletHelperOwnerParams & { ruleId: number; spendingLimit: string }) {
    const { spendingLimitPolicyId } = this.#getDeploymentOrThrow(networkId)
    const smartWalletAddress = this.getAddress({ networkId, ownerAddress })
    const contextRule = await this.#simulateRead({
      networkId,
      contractId: smartWalletAddress,
      method: 'get_context_rule',
      args: [nativeToScVal(ruleId, { type: 'u32' })],
    })

    return {
      contractId: spendingLimitPolicyId,
      method: 'set_spending_limit',
      args: [
        nativeToScVal(BigInt(spendingLimit), { type: 'i128' }),
        contextRule,
        new Address(smartWalletAddress).toScVal(),
      ],
    }
  }

  static buildTransferInvocation({
    tokenContractId,
    from,
    to,
    amount,
  }: {
    tokenContractId: string
    from: string
    to: string
    amount: string
  }) {
    return {
      contractId: tokenContractId,
      method: 'transfer',
      args: [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(BigInt(amount), { type: 'i128' })],
    }
  }

  static parseContextRuleId(returnValue?: xdr.ScVal): number {
    if (!returnValue) throw new Error('Context rule was not returned')

    return Number(scValToNative(returnValue).id)
  }

  static async getLatestLedger(networkId: string): Promise<number> {
    const { server } = this.#getDeploymentOrThrow(networkId)
    const { sequence } = await server.getLatestLedger()

    return sequence
  }

  /**
   * Executes a due payment signed only by the executor key, which also pays the fee. Each auth context of the smart
   * wallet is matched to the executor rule of its contract: the scheduled payments call and the token transfer.
   */
  static async executeDuePayment({
    smartWallet,
    executorKey,
    agreement,
  }: {
    smartWallet: TStellarSmartWallet
    executorKey: string
    agreement: TStellarScheduledPaymentsAgreement
  }): Promise<string> {
    const { networkId } = smartWallet
    const { server } = this.#getDeploymentOrThrow(networkId)
    const { contract } = StellarScheduledPaymentsHelper.getDeploymentOrThrow(networkId)
    const executorKeypair = Keypair.fromSecret(executorKey)

    if (executorKeypair.publicKey() !== smartWallet.executorAddress) throw new Error('Invalid executor key')

    const ruleIdByContractId = new Map<string, number>(
      smartWallet.tokenRules.map(({ tokenContractId, ruleId }) => [tokenContractId, ruleId])
    )

    if (smartWallet.scheduledPaymentsRuleId !== undefined) {
      ruleIdByContractId.set(contract.contractId(), smartWallet.scheduledPaymentsRuleId)
    }

    const { method, args } = StellarScheduledPaymentsHelper.buildInvocation(smartWallet.address, {
      type: 'execute',
      agreementId: agreement.id,
    })

    const transaction = await this.#buildAuthorizedInvocation({
      networkId,
      sourceAddress: smartWallet.executorAddress,
      smartWalletAddress: smartWallet.address,
      signerAddress: smartWallet.executorAddress,
      contractId: contract.contractId(),
      method,
      args,
      getRuleIds: contexts =>
        contexts.map(contextContractId => {
          const ruleId = ruleIdByContractId.get(contextContractId)

          if (ruleId === undefined) throw new Error(`Executor is not allowed to call ${contextContractId}`)

          return ruleId
        }),
    })

    transaction.sign(executorKeypair)

    const response = await server.sendTransaction(transaction)

    if (response.status === 'ERROR') throw new Error(`Automatic payment submission failed for ${response.hash}`)

    await StellarScheduledPaymentsHelper.waitForTransaction({ networkId, hash: response.hash })

    return response.hash
  }

  static async #buildAuthorizedInvocation({
    networkId,
    sourceAddress,
    smartWalletAddress,
    signerAddress,
    contractId,
    method,
    args,
    getRuleIds,
  }: {
    networkId: string
    sourceAddress: string
    smartWalletAddress: string
    signerAddress: string
    contractId: string
    method: string
    args: xdr.ScVal[]
    getRuleIds: (contextContractIds: string[]) => number[]
  }): Promise<Transaction> {
    const { server } = this.#getDeploymentOrThrow(networkId)
    const networkPassphrase = StellarScheduledPaymentsHelper.getNetworkPassphrase(networkId)
    const sourceAccount = await server.getAccount(sourceAddress)

    const buildTransaction = (auth?: xdr.SorobanAuthorizationEntry[]) =>
      new TransactionBuilder(new Account(sourceAccount.accountId(), sourceAccount.sequenceNumber()), {
        fee: BASE_FEE,
        networkPassphrase,
      })
        .addOperation(Operation.invokeContractFunction({ contract: contractId, function: method, args, auth }))
        .setTimeout(300)
        .build()

    const recordingSimulation = await server.simulateTransaction(buildTransaction())

    if (rpc.Api.isSimulationError(recordingSimulation)) throw new Error(recordingSimulation.error)

    const { sequence } = await server.getLatestLedger()
    const signatureExpirationLedger = sequence + 100

    const authEntries = (recordingSimulation.result?.auth ?? []).flatMap(entry => {
      const credentials = entry.credentials()

      if (credentials.switch().name !== 'sorobanCredentialsAddress') return [entry]

      const authAddress = Address.fromScAddress(credentials.address().address()).toString()

      if (authAddress !== smartWalletAddress) throw new Error(`Unexpected authorization request for ${authAddress}`)

      return this.#authorizeSmartWalletEntry({
        entry,
        smartWalletAddress,
        signerAddress,
        signatureExpirationLedger,
        networkPassphrase,
        getRuleIds,
      })
    })

    const authorizedTransaction = buildTransaction(authEntries)
    const enforcingSimulation = await server.simulateTransaction(authorizedTransaction)

    if (rpc.Api.isSimulationError(enforcingSimulation)) throw new Error(enforcingSimulation.error)

    return rpc.assembleTransaction(authorizedTransaction, enforcingSimulation).build()
  }

  static #authorizeSmartWalletEntry({
    entry,
    smartWalletAddress,
    signerAddress,
    signatureExpirationLedger,
    networkPassphrase,
    getRuleIds,
  }: {
    entry: xdr.SorobanAuthorizationEntry
    smartWalletAddress: string
    signerAddress: string
    signatureExpirationLedger: number
    networkPassphrase: string
    getRuleIds: (contextContractIds: string[]) => number[]
  }): xdr.SorobanAuthorizationEntry[] {
    const signedEntry = xdr.SorobanAuthorizationEntry.fromXDR(entry.toXDR())
    const credentials = signedEntry.credentials().address()
    const ruleIds = getRuleIds(this.#getContextContractIds(signedEntry.rootInvocation()))
    const ruleIdsScVal = xdr.ScVal.scvVec(ruleIds.map(ruleId => nativeToScVal(ruleId, { type: 'u32' })))

    credentials.signatureExpirationLedger(signatureExpirationLedger)
    // `AuthPayload` struct: fields sorted by name, the delegated signer doesn't carry signature bytes
    credentials.signature(
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('context_rule_ids'), val: ruleIdsScVal }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol('signers'),
          val: xdr.ScVal.scvMap([
            new xdr.ScMapEntry({
              key: this.#buildDelegatedSigner(signerAddress),
              val: xdr.ScVal.scvBytes(Buffer.alloc(0)),
            }),
          ]),
        }),
      ])
    )

    const signaturePayload = hash(
      xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
        new xdr.HashIdPreimageSorobanAuthorization({
          networkId: hash(Buffer.from(networkPassphrase)),
          nonce: credentials.nonce(),
          signatureExpirationLedger,
          invocation: signedEntry.rootInvocation(),
        })
      ).toXDR()
    )

    // The smart wallet calls `signer.require_auth_for_args((AuthDigestPreimage,))` in `__check_auth`. The signer is the
    // transaction source, so the authorization is given by the transaction signature.
    const delegatedEntry = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: new Address(smartWalletAddress).toScAddress(),
            functionName: '__check_auth',
            args: [
              xdr.ScVal.scvMap([
                new xdr.ScMapEntry({
                  key: xdr.ScVal.scvSymbol('account'),
                  val: new Address(smartWalletAddress).toScVal(),
                }),
                new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('context_rule_ids'), val: ruleIdsScVal }),
                new xdr.ScMapEntry({
                  key: xdr.ScVal.scvSymbol('signature_payload'),
                  val: xdr.ScVal.scvBytes(signaturePayload),
                }),
              ]),
            ],
          })
        ),
        subInvocations: [],
      }),
    })

    return [signedEntry, delegatedEntry]
  }

  // Contexts checked by `__check_auth` follow the authorized invocation tree order
  static #getContextContractIds(invocation: xdr.SorobanAuthorizedInvocation): string[] {
    const fn = invocation.function()
    const contractIds =
      fn.switch().name === 'sorobanAuthorizedFunctionTypeContractFn'
        ? [Address.fromScAddress(fn.contractFn().contractAddress()).toString()]
        : ['']

    return [...contractIds, ...invocation.subInvocations().flatMap(sub => this.#getContextContractIds(sub))]
  }

  static #buildDelegatedSigner(address: string): xdr.ScVal {
    return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Delegated'), new Address(address).toScVal()])
  }

  static #buildAddContextRuleArgs({
    targetContractId,
    name,
    executorAddress,
    validUntil,
    policies,
  }: {
    targetContractId: string
    name: string
    executorAddress: string
    validUntil: number
    policies: xdr.ScVal
  }): xdr.ScVal[] {
    return [
      xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('CallContract'), new Address(targetContractId).toScVal()]),
      nativeToScVal(name, { type: 'string' }),
      nativeToScVal(validUntil, { type: 'u32' }),
      xdr.ScVal.scvVec([this.#buildDelegatedSigner(executorAddress)]),
      policies,
    ]
  }

  static async #simulateRead({
    networkId,
    contractId,
    method,
    args,
  }: {
    networkId: string
    contractId: string
    method: string
    args: xdr.ScVal[]
  }): Promise<xdr.ScVal> {
    const { server } = this.#getDeploymentOrThrow(networkId)
    const transaction = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
      fee: BASE_FEE,
      networkPassphrase: StellarScheduledPaymentsHelper.getNetworkPassphrase(networkId),
    })
      .addOperation(Operation.invokeContractFunction({ contract: contractId, function: method, args }))
      .setTimeout(30)
      .build()

    const response = await server.simulateTransaction(transaction)

    if (rpc.Api.isSimulationError(response)) throw new Error(response.error)

    if (!response.result) throw new Error(`Simulation of ${method} returned no result`)

    return response.result.retval
  }

  static #toPreparedTransaction(transaction: Transaction): TPreparedTransaction {
    return {
      xdr: transaction.toXDR(),
      fee: new BSBigUnitAmount(transaction.fee, BSStellarConstants.NATIVE_TOKEN.decimals).toHuman().toFormatted(),
    }
  }
}
