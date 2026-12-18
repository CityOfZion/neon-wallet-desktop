import { BSBigHumanAmount, BSBigUnitAmount, type TBSToken } from '@cityofzion/blockchain-service'
import { BSStellarConstants, type TBSStellarNetworkId } from '@cityofzion/bs-stellar'
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Contract,
  Keypair,
  nativeToScVal,
  Operation,
  rpc,
  scValToNative,
  StrKey,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk'
import { addMonths, addWeeks } from 'date-fns'
import { match } from 'ts-pattern'

import type {
  TStellarScheduledPaymentsAgreement,
  TStellarScheduledPaymentsContractError,
  TStellarScheduledPaymentsContractType,
  TStellarScheduledPaymentsHelperAction,
  TStellarScheduledPaymentsHelperBuildTimestampsParams,
  TStellarScheduledPaymentsHelperBuildTransactionParams,
  TStellarScheduledPaymentsHelperNetworkParams,
  TStellarScheduledPaymentsPaymentRecord,
  TStellarScheduledPaymentsStatus,
} from '@shared/types/helpers'

type TRawAgreement = {
  id: bigint
  payer: string
  receiver: string
  token: string
  contract_type: [TStellarScheduledPaymentsContractType] | TStellarScheduledPaymentsContractType
  flat_amount: bigint
  percent_bps: number
  payment_timestamps: bigint[]
  next_payment_index: number
  last_amount_paid: bigint
  status: [TStellarScheduledPaymentsStatus] | TStellarScheduledPaymentsStatus
}

type TRawPaymentRecord = {
  agreement_id: bigint
  receiver: string
  token: string
  amount: bigint
  timestamp: bigint
}

/**
 * FractaPay payment agreements contract (https://github.com/CityOfZion/S37). An account payer signs every call; a
 * Smart Wallet payer also lets Neon's executor key execute due payments (see `StellarSmartWalletHelper`).
 */
export class StellarScheduledPaymentsHelper {
  static readonly maxNumberOfPayments = 24
  static readonly automaticExecutionGracePeriodInSeconds = 5 * 60
  static readonly tokenDecimals = BSStellarConstants.SAC_TOKEN_DECIMALS

  // Testnet only for now. The default RPC (COZ proxy) rejects `simulateTransaction`, so a Soroban RPC is set
  static readonly #deploymentByNetworkId: Partial<
    Record<TBSStellarNetworkId, { contractId: string; sorobanRpcUrl: string }>
  > = {
    testnet: {
      contractId: 'CB3DVCQ7Q72XK537PJUHPYMUWHMCHCPXC37ATXTQUKIDEUNMGUF34NDR',
      sorobanRpcUrl: 'https://soroban-testnet.stellar.org',
    },
  }

  // Mirrors `ContractError` in the contract source
  static readonly #contractErrorByCode: Record<number, TStellarScheduledPaymentsContractError> = {
    1: 'agreementNotFound',
    2: 'paymentNotDue',
    3: 'afterEnd',
    4: 'invalidWindow',
    5: 'invalidAmount',
    6: 'invalidBps',
    7: 'insufficientBalance',
    8: 'wrongStatus',
  }

  static isNetworkSupported(networkId: string): boolean {
    return !!this.#deploymentByNetworkId[networkId as TBSStellarNetworkId]
  }

  static getDeploymentOrThrow(networkId: string): { contract: Contract; server: rpc.Server } {
    const deployment = this.#deploymentByNetworkId[networkId as TBSStellarNetworkId]

    if (!deployment) throw new Error(`Scheduled payments are not available on Stellar network ${networkId}`)

    return { contract: new Contract(deployment.contractId), server: new rpc.Server(deployment.sorobanRpcUrl) }
  }

  static getNetworkPassphrase(networkId: string): string {
    const passphrase = BSStellarConstants.NETWORK_PASSPHRASE_BY_NETWORK_ID[networkId as TBSStellarNetworkId]

    if (!passphrase) throw new Error(`Unknown Stellar network ${networkId}`)

    return passphrase
  }

  static getTokenContractId(token: TBSToken, networkId: string): string {
    const asset =
      token.hash === BSStellarConstants.NATIVE_TOKEN.hash ? Asset.native() : new Asset(token.symbol, token.hash)

    return asset.contractId(this.getNetworkPassphrase(networkId))
  }

  static toRawAmount(humanAmount: string): string {
    return new BSBigHumanAmount(humanAmount, this.tokenDecimals).toUnit().toFixed(0)
  }

  static formatRawAmount(rawAmount: string): string {
    return new BSBigUnitAmount(rawAmount, this.tokenDecimals).toHuman().toFormatted()
  }

  static buildPaymentTimestamps({
    firstPaymentDate,
    frequency,
    numberOfPayments,
  }: TStellarScheduledPaymentsHelperBuildTimestampsParams): number[] {
    const count = frequency === 'once' ? 1 : numberOfPayments

    return Array.from({ length: count }, (_, index) => {
      const date = match(frequency)
        .with('once', () => firstPaymentDate)
        .with('weekly', () => addWeeks(firstPaymentDate, index))
        .with('monthly', () => addMonths(firstPaymentDate, index))
        .exhaustive()

      return Math.floor(date.getTime() / 1000)
    })
  }

  static getNextPaymentTimestamp(agreement: TStellarScheduledPaymentsAgreement): number | undefined {
    return agreement.paymentTimestamps[agreement.nextPaymentIndex]
  }

  static isCompleted(agreement: TStellarScheduledPaymentsAgreement): boolean {
    return agreement.nextPaymentIndex >= agreement.paymentTimestamps.length
  }

  // Includes paused agreements, which can be resumed
  static hasPendingPayments(agreement: TStellarScheduledPaymentsAgreement): boolean {
    return agreement.status !== 'Ended' && !this.isCompleted(agreement)
  }

  static getLastPaymentTimestamp(agreements: TStellarScheduledPaymentsAgreement[]): number | undefined {
    const lastPaymentTimestamps = agreements
      .filter(agreement => this.hasPendingPayments(agreement))
      .flatMap(({ paymentTimestamps }) => paymentTimestamps.slice(-1))

    return lastPaymentTimestamps.length > 0 ? Math.max(...lastPaymentTimestamps) : undefined
  }

  static isDue(agreement: TStellarScheduledPaymentsAgreement, nowInSeconds = Date.now() / 1000): boolean {
    const nextPaymentTimestamp = this.getNextPaymentTimestamp(agreement)

    return agreement.status === 'Active' && nextPaymentTimestamp !== undefined && nextPaymentTimestamp <= nowInSeconds
  }

  // Due Smart Wallet payments are left to the executor for a while before they can be paid manually
  static isAwaitingAutomaticExecution(
    agreement: TStellarScheduledPaymentsAgreement,
    nowInSeconds = Date.now() / 1000
  ): boolean {
    const nextPaymentTimestamp = this.getNextPaymentTimestamp(agreement)

    return (
      this.isDue(agreement, nowInSeconds) &&
      nextPaymentTimestamp !== undefined &&
      nowInSeconds - nextPaymentTimestamp < this.automaticExecutionGracePeriodInSeconds
    )
  }

  static getContractErrorKey(error: unknown): TStellarScheduledPaymentsContractError | undefined {
    const message = error instanceof Error ? error.message : String(error)
    const code = /Error\(Contract, #(\d+)\)/.exec(message)?.[1]

    return code ? this.#contractErrorByCode[Number(code)] : undefined
  }

  static async getAgreements({
    payerAddress,
    ...network
  }: TStellarScheduledPaymentsHelperNetworkParams & { payerAddress: string }): Promise<
    TStellarScheduledPaymentsAgreement[]
  > {
    const { contract } = this.getDeploymentOrThrow(network.networkId)
    const idsScVal = await this.simulateContractCall({
      ...network,
      contractId: contract.contractId(),
      sourceAddress: payerAddress,
      method: 'get_payer_agreements',
      args: [new Address(payerAddress).toScVal()],
    })

    const ids: bigint[] = scValToNative(idsScVal) ?? []

    const agreements = await Promise.all(
      ids.map(async id => {
        const agreementScVal = await this.simulateContractCall({
          ...network,
          contractId: contract.contractId(),
          sourceAddress: payerAddress,
          method: 'get_agreement',
          args: [nativeToScVal(id, { type: 'u64' })],
        })

        return this.#parseAgreement(scValToNative(agreementScVal))
      })
    )

    return agreements.sort((firstAgreement, secondAgreement) =>
      Number(BigInt(secondAgreement.id) - BigInt(firstAgreement.id))
    )
  }

  static async getPaymentHistory({
    payerAddress,
    ...network
  }: TStellarScheduledPaymentsHelperNetworkParams & { payerAddress: string }): Promise<
    TStellarScheduledPaymentsPaymentRecord[]
  > {
    const { contract } = this.getDeploymentOrThrow(network.networkId)
    const historyScVal = await this.simulateContractCall({
      ...network,
      contractId: contract.contractId(),
      sourceAddress: payerAddress,
      method: 'get_payment_history',
      args: [new Address(payerAddress).toScVal()],
    })

    const records: TRawPaymentRecord[] = scValToNative(historyScVal) ?? []

    return records
      .map(record => ({
        agreementId: record.agreement_id.toString(),
        receiver: record.receiver,
        tokenContractId: record.token,
        amount: record.amount.toString(),
        timestamp: Number(record.timestamp),
      }))
      .sort((firstRecord, secondRecord) => secondRecord.timestamp - firstRecord.timestamp)
  }

  // Simulation errors (e.g. a payment not due yet) are thrown here, before asking to sign
  static async buildTransaction({
    networkId,
    payerAddress,
    action,
  }: TStellarScheduledPaymentsHelperBuildTransactionParams): Promise<{ xdr: string; fee: string }> {
    const { contract, server } = this.getDeploymentOrThrow(networkId)
    const sourceAccount = await server.getAccount(payerAddress)
    const { method, args } = this.buildInvocation(payerAddress, action)

    const transaction = new TransactionBuilder(sourceAccount, {
      fee: BASE_FEE,
      networkPassphrase: this.getNetworkPassphrase(networkId),
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(300)
      .build()

    const preparedTransaction = await server.prepareTransaction(transaction)

    return {
      xdr: preparedTransaction.toXDR(),
      fee: new BSBigUnitAmount(preparedTransaction.fee, BSStellarConstants.NATIVE_TOKEN.decimals)
        .toHuman()
        .toFormatted(),
    }
  }

  // Keeps the rejection reason (e.g. txBAD_SEQ) in the error
  static async sendTransaction({ networkId, signedXdr }: { networkId: string; signedXdr: string }): Promise<string> {
    const { server } = this.getDeploymentOrThrow(networkId)
    const transaction = TransactionBuilder.fromXDR(signedXdr, this.getNetworkPassphrase(networkId))
    const response = await server.sendTransaction(transaction)

    if (response.status === 'PENDING' || response.status === 'DUPLICATE') return response.hash

    const reason = match(response)
      .with({ status: 'ERROR' }, ({ errorResult }) => {
        const result = errorResult?.result()
        if (!result) return undefined
        const name = result.switch().name
        const innerResults = match(name)
          .with('txFailed', () =>
            result
              .results()
              .map(operationResult => operationResult.switch().name)
              .join(', ')
          )
          .otherwise(() => undefined)
        return innerResults ? `${name}: ${innerResults}` : name
      })
      .otherwise(() => undefined)

    throw new Error(`Transaction submission failed with status ${response.status}${reason ? ` (${reason})` : ''}`)
  }

  static async waitForTransaction({
    networkId,
    hash,
  }: {
    networkId: string
    hash: string
  }): Promise<xdr.ScVal | undefined> {
    const { server } = this.getDeploymentOrThrow(networkId)
    const response = await server.pollTransaction(hash, { attempts: 20, sleepStrategy: () => 1500 })

    return match(response)
      .with({ status: rpc.Api.GetTransactionStatus.SUCCESS }, ({ returnValue }) => returnValue)
      .with({ status: rpc.Api.GetTransactionStatus.FAILED }, () => {
        throw new Error(`Transaction ${hash} failed`)
      })
      .otherwise(() => {
        throw new Error(`Transaction ${hash} was not confirmed in time`)
      })
  }

  static buildInvocation(
    payerAddress: string,
    action: TStellarScheduledPaymentsHelperAction
  ): { method: string; args: xdr.ScVal[] } {
    return match(action)
      .with({ type: 'create' }, ({ receiverAddress, tokenContractId, amount, paymentTimestamps }) => ({
        method: 'create_agreement',
        args: [
          new Address(payerAddress).toScVal(),
          new Address(receiverAddress).toScVal(),
          new Address(tokenContractId).toScVal(),
          // Unit enum variants are encoded as a vector with the variant symbol
          xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Flat')]),
          nativeToScVal(BigInt(amount), { type: 'i128' }),
          nativeToScVal(0, { type: 'u32' }),
          xdr.ScVal.scvVec(paymentTimestamps.map(timestamp => nativeToScVal(BigInt(timestamp), { type: 'u64' }))),
        ],
      }))
      .with({ type: 'execute' }, ({ agreementId }) => ({
        method: 'execute_due_payment',
        // The reference amount is only used by Royalties/Mix agreements, which are not supported here
        args: [nativeToScVal(BigInt(agreementId), { type: 'u64' }), nativeToScVal(0n, { type: 'i128' })],
      }))
      .with({ type: 'pause' }, { type: 'resume' }, { type: 'end' }, ({ type, agreementId }) => ({
        method: `${type}_agreement`,
        args: [nativeToScVal(BigInt(agreementId), { type: 'u64' })],
      }))
      .exhaustive()
  }

  // Read-only calls are only simulated, so any account can be the source (Smart Wallets can't)
  static async simulateContractCall({
    networkId,
    contractId,
    sourceAddress,
    method,
    args,
  }: TStellarScheduledPaymentsHelperNetworkParams & {
    contractId: string
    sourceAddress?: string
    method: string
    args: xdr.ScVal[]
  }): Promise<xdr.ScVal> {
    const { server } = this.getDeploymentOrThrow(networkId)
    const simulationSourceAddress =
      sourceAddress && StrKey.isValidEd25519PublicKey(sourceAddress) ? sourceAddress : Keypair.random().publicKey()

    const transaction = new TransactionBuilder(new Account(simulationSourceAddress, '0'), {
      fee: BASE_FEE,
      networkPassphrase: this.getNetworkPassphrase(networkId),
    })
      .addOperation(Operation.invokeContractFunction({ contract: contractId, function: method, args }))
      .setTimeout(30)
      .build()

    const response = await server.simulateTransaction(transaction)

    if (rpc.Api.isSimulationError(response)) throw new Error(response.error)

    if (!response.result) throw new Error(`Simulation of ${method} returned no result`)

    return response.result.retval
  }

  static #parseEnum<T extends string>(value: [T] | T): T {
    return Array.isArray(value) ? value[0] : value
  }

  static #parseAgreement(raw: TRawAgreement): TStellarScheduledPaymentsAgreement {
    return {
      id: raw.id.toString(),
      payer: raw.payer,
      receiver: raw.receiver,
      tokenContractId: raw.token,
      contractType: this.#parseEnum(raw.contract_type),
      flatAmount: raw.flat_amount.toString(),
      percentBps: Number(raw.percent_bps),
      paymentTimestamps: raw.payment_timestamps.map(timestamp => Number(timestamp)),
      nextPaymentIndex: Number(raw.next_payment_index),
      lastAmountPaid: raw.last_amount_paid.toString(),
      status: this.#parseEnum(raw.status),
    }
  }
}
