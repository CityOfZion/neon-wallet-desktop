import { BSBigHumanAmount, BSBigUnitAmount, type TBSToken } from '@cityofzion/blockchain-service'
import { BSNeoXConstants } from '@cityofzion/bs-neox'
import { ethers } from 'ethers'
import { match } from 'ts-pattern'

import safeModuleDeployments from '@renderer/assets/data/safe-module-deployments.json'

import type {
  TEthereumScheduledPaymentsAllowance,
  TEthereumScheduledPaymentsBlockchain,
  TEthereumScheduledPaymentsHelperNetworkParams,
  TEthereumScheduledPaymentsPayload,
  TStellarScheduledPaymentsFrequency,
} from '@shared/types/helpers'
import type { TEthereumScheduledPayment } from '@shared/types/store'

type TDeployment = {
  safeSingleton: string
  proxyFactory: string
  fallbackHandler: string
  multiSendCallOnly: string
  safeModuleSetup: string
  allowanceModule: string
}

// Executor balances, in native token units
type TExecutorAmounts = {
  startingBalance: string
  topUpAmount: string
  minimumBalance: string
}

type TNetworkConfig = {
  blockchain: TEthereumScheduledPaymentsBlockchain
  nativeTokenSymbol: string
  executorAmounts: TExecutorAmounts
}

type TModuleDeployment = {
  name: string
  address: string
  // CREATE2 factory and the original deployment call data
  factory: string
  data: string
}

/**
 * Scheduled payments on EVM blockchains through a Safe (v1.4.1) with the AllowanceModule. Each schedule has a
 * delegate that signs its transfers, which are sent by the executor (the only account that pays gas).
 */
export class EthereumScheduledPaymentsHelper {
  static readonly maxNumberOfPayments = 24

  static readonly automaticExecutionGracePeriodInSeconds = 5 * 60

  // The AllowanceModule uses the zero address for the native token
  static readonly nativeTokenAddress = ethers.ZeroAddress

  static readonly #deployment: TDeployment = {
    safeSingleton: '0x29fcB43b46531BcA003ddC8FCB67FFE91900C762',
    proxyFactory: '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67',
    fallbackHandler: '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99',
    multiSendCallOnly: '0x9641d764fc13c8B624c04430C7356C1C7C8102e2',
    // Delegate called by the Safe setup to enable the module on creation
    safeModuleSetup: '0x2dd68b007B46fBe91B9A7c3EDa5A7a1063cB5b47',
    allowanceModule: '0xAA46724893dedD72658219405185Fb0Fc91e091C',
  }

  static readonly #moduleDeployments: TModuleDeployment[] = safeModuleDeployments

  // An execution costs ~110k gas. The minimum balance covers one execution during a fee spike.
  static readonly #ethereumExecutorAmounts: TExecutorAmounts = {
    startingBalance: '0.01',
    topUpAmount: '0.01',
    minimumBalance: '0.003',
  }

  static readonly #neoXExecutorAmounts: TExecutorAmounts = {
    startingBalance: '0.1',
    topUpAmount: '0.1',
    minimumBalance: '0.02',
  }

  static readonly #networkConfigByNetworkId: Record<string, TNetworkConfig> = {
    // Ethereum mainnet
    '1': { blockchain: 'ethereum', nativeTokenSymbol: 'ETH', executorAmounts: this.#ethereumExecutorAmounts },
    // Sepolia
    '11155111': { blockchain: 'ethereum', nativeTokenSymbol: 'ETH', executorAmounts: this.#ethereumExecutorAmounts },
    [BSNeoXConstants.MAINNET_NETWORK.id]: {
      blockchain: 'neox',
      nativeTokenSymbol: 'GAS',
      executorAmounts: this.#neoXExecutorAmounts,
    },
    [BSNeoXConstants.TESTNET_NETWORK.id]: {
      blockchain: 'neox',
      nativeTokenSymbol: 'GAS',
      executorAmounts: this.#neoXExecutorAmounts,
    },
  }

  // Same salt for every owner: one Safe per account and network
  static readonly #saltNonce = BigInt(ethers.id('neon-wallet:ethereum-safe:v1'))

  // Months use 28-day periods, so each payment falls in a different one (`uint16` limits periods to ~45 days)
  static readonly #periodInMinutesByFrequency: Record<TStellarScheduledPaymentsFrequency, number> = {
    once: 0,
    weekly: 7 * 24 * 60,
    monthly: 28 * 24 * 60,
  }

  // The allowance base must not be in the future when the transaction is mined
  static readonly #resetBaseMarginInMinutes = 30

  static readonly #safeInterface = new ethers.Interface([
    'function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)',
    'function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool)',
    'function isModuleEnabled(address module) view returns (bool)',
  ])

  static readonly #proxyFactoryInterface = new ethers.Interface([
    'function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address)',
    'function proxyCreationCode() pure returns (bytes)',
  ])

  static readonly #safeModuleSetupInterface = new ethers.Interface(['function enableModules(address[] modules)'])

  static readonly #multiSendInterface = new ethers.Interface(['function multiSend(bytes transactions) payable'])

  static readonly #allowanceModuleInterface = new ethers.Interface([
    'function addDelegate(address delegate)',
    'function removeDelegate(address delegate, bool removeAllowances)',
    'function setAllowance(address delegate, address token, uint96 allowanceAmount, uint16 resetTimeMin, uint32 resetBaseMin)',
    'function executeAllowanceTransfer(address safe, address token, address to, uint96 amount, address paymentToken, uint96 payment, address delegate, bytes signature)',
    'function getTokenAllowance(address safe, address delegate, address token) view returns (uint256[5])',
    'function generateTransferHash(address safe, address token, address to, uint96 amount, address paymentToken, uint96 payment, uint16 nonce) view returns (bytes32)',
  ])

  static readonly #erc20Interface = new ethers.Interface([
    'function transfer(address to, uint256 amount) returns (bool)',
    'function balanceOf(address account) view returns (uint256)',
  ])

  static isNetworkSupported(networkId: string): boolean {
    return !!this.#networkConfigByNetworkId[networkId]
  }

  static #getNetworkConfigOrThrow(networkId: string): TNetworkConfig {
    const networkConfig = this.#networkConfigByNetworkId[networkId]

    if (!networkConfig) throw new Error(`Scheduled payments are not available on network ${networkId}`)

    return networkConfig
  }

  static #getDeploymentOrThrow(networkId: string): TDeployment {
    this.#getNetworkConfigOrThrow(networkId)

    return this.#deployment
  }

  static getBlockchain(networkId: string): TEthereumScheduledPaymentsBlockchain | undefined {
    return this.#networkConfigByNetworkId[networkId]?.blockchain
  }

  static getNativeTokenSymbol(networkId: string): string {
    return this.#networkConfigByNetworkId[networkId]?.nativeTokenSymbol ?? 'ETH'
  }

  static getExecutorAmounts(networkId: string): TExecutorAmounts {
    return this.#networkConfigByNetworkId[networkId]?.executorAmounts ?? this.#ethereumExecutorAmounts
  }

  // Neo X anti-MEV RPCs only cache plain transactions, so another RPC of the network is used
  static getRpcUrl({ networkId, url }: { networkId: string; url: string }): string {
    const antiMevUrls: string[] = BSNeoXConstants.ANTI_MEV_RPC_LIST_BY_NETWORK_ID[networkId] ?? []

    if (!antiMevUrls.includes(url)) return url

    const rpcUrls: string[] = BSNeoXConstants.RPC_LIST_BY_NETWORK_ID[networkId] ?? []

    return rpcUrls.find(rpcUrl => !antiMevUrls.includes(rpcUrl)) ?? url
  }

  static getProvider({ networkId, rpcUrl }: TEthereumScheduledPaymentsHelperNetworkParams): ethers.JsonRpcProvider {
    return new ethers.JsonRpcProvider(rpcUrl, Number(networkId), { staticNetwork: true })
  }

  static isNativeToken(token: TBSToken): boolean {
    return !ethers.isAddress(token.hash) || token.hash === this.nativeTokenAddress
  }

  static getTokenAddress(token: TBSToken): string {
    return this.isNativeToken(token) ? this.nativeTokenAddress : ethers.getAddress(token.hash)
  }

  static toRawAmount(humanAmount: string, decimals: number): string {
    return new BSBigHumanAmount(humanAmount, decimals).toUnit().toFixed(0)
  }

  static formatRawAmount(rawAmount: string | bigint, decimals: number): string {
    return new BSBigUnitAmount(rawAmount.toString(), decimals).toHuman().toFormatted()
  }

  static #buildInitializer(networkId: string, ownerAddress: string): string {
    const deployment = this.#getDeploymentOrThrow(networkId)

    return this.#safeInterface.encodeFunctionData('setup', [
      [ownerAddress],
      1,
      deployment.safeModuleSetup,
      this.#safeModuleSetupInterface.encodeFunctionData('enableModules', [[deployment.allowanceModule]]),
      deployment.fallbackHandler,
      ethers.ZeroAddress,
      0,
      ethers.ZeroAddress,
    ])
  }

  static async getSafeAddress({
    ownerAddress,
    ...network
  }: TEthereumScheduledPaymentsHelperNetworkParams & { ownerAddress: string }): Promise<string> {
    const deployment = this.#getDeploymentOrThrow(network.networkId)
    const proxyFactory = new ethers.Contract(
      deployment.proxyFactory,
      this.#proxyFactoryInterface,
      this.getProvider(network)
    )
    const proxyCreationCode: string = await proxyFactory.proxyCreationCode()
    const initializerHash = ethers.keccak256(this.#buildInitializer(network.networkId, ownerAddress))
    const salt = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(['bytes32', 'uint256'], [initializerHash, this.#saltNonce])
    )
    const initCode = ethers.concat([
      proxyCreationCode,
      ethers.AbiCoder.defaultAbiCoder().encode(['address'], [deployment.safeSingleton]),
    ])

    return ethers.getCreate2Address(deployment.proxyFactory, salt, ethers.keccak256(initCode))
  }

  static async isDeployed({
    address,
    ...network
  }: TEthereumScheduledPaymentsHelperNetworkParams & { address: string }): Promise<boolean> {
    return (await this.getProvider(network).getCode(address)) !== '0x'
  }

  // Replays the original deployment of the missing Safe modules, so they get the same address on every network
  static async buildMissingModulesPayloads(
    network: TEthereumScheduledPaymentsHelperNetworkParams
  ): Promise<TEthereumScheduledPaymentsPayload[]> {
    this.#getDeploymentOrThrow(network.networkId)

    const isDeployedList = await Promise.all(
      this.#moduleDeployments.map(({ address }) => this.isDeployed({ ...network, address }))
    )

    return this.#moduleDeployments
      .filter((_moduleDeployment, index) => !isDeployedList[index])
      .map(({ factory, data }) => ({ to: factory, data }))
  }

  static buildCreateSafePayload({
    networkId,
    ownerAddress,
  }: {
    networkId: string
    ownerAddress: string
  }): TEthereumScheduledPaymentsPayload {
    const deployment = this.#getDeploymentOrThrow(networkId)

    return {
      to: deployment.proxyFactory,
      data: this.#proxyFactoryInterface.encodeFunctionData('createProxyWithNonce', [
        deployment.safeSingleton,
        this.#buildInitializer(networkId, ownerAddress),
        this.#saltNonce,
      ]),
    }
  }

  static #buildSafeTransactionPayload({
    safeAddress,
    ownerAddress,
    to,
    value = 0n,
    data,
    isDelegateCall = false,
  }: {
    safeAddress: string
    ownerAddress: string
    to: string
    value?: bigint
    data: string
    isDelegateCall?: boolean
  }): TEthereumScheduledPaymentsPayload {
    const signature = ethers.concat([
      ethers.zeroPadValue(ownerAddress, 32),
      ethers.zeroPadValue('0x', 32),
      ethers.toBeHex(1, 1),
    ])

    return {
      to: safeAddress,
      data: this.#safeInterface.encodeFunctionData('execTransaction', [
        to,
        value,
        data,
        isDelegateCall ? 1 : 0,
        0,
        0,
        0,
        ethers.ZeroAddress,
        ethers.ZeroAddress,
        signature,
      ]),
    }
  }

  static #buildMultiSendPayload({
    networkId,
    safeAddress,
    ownerAddress,
    calls,
  }: {
    networkId: string
    safeAddress: string
    ownerAddress: string
    calls: { to: string; data: string }[]
  }): TEthereumScheduledPaymentsPayload {
    const transactions = ethers.concat(
      calls.map(({ to, data }) =>
        ethers.solidityPacked(
          ['uint8', 'address', 'uint256', 'uint256', 'bytes'],
          [0, to, 0, ethers.dataLength(data), data]
        )
      )
    )

    return this.#buildSafeTransactionPayload({
      safeAddress,
      ownerAddress,
      to: this.#getDeploymentOrThrow(networkId).multiSendCallOnly,
      data: this.#multiSendInterface.encodeFunctionData('multiSend', [transactions]),
      isDelegateCall: true,
    })
  }

  static buildAddSchedulePayload({
    networkId,
    safeAddress,
    ownerAddress,
    delegateAddress,
    tokenAddress,
    amount,
    frequency,
    firstPaymentTimestamp,
    nowInSeconds = Date.now() / 1000,
  }: {
    networkId: string
    safeAddress: string
    ownerAddress: string
    delegateAddress: string
    tokenAddress: string
    amount: string
    frequency: TStellarScheduledPaymentsFrequency
    firstPaymentTimestamp: number
    nowInSeconds?: number
  }): TEthereumScheduledPaymentsPayload {
    const { allowanceModule } = this.#getDeploymentOrThrow(networkId)
    const periodInMinutes = this.#periodInMinutesByFrequency[frequency]
    const firstPaymentMinute = Math.floor(firstPaymentTimestamp / 60)
    const latestBaseMinute = Math.floor(nowInSeconds / 60) - this.#resetBaseMarginInMinutes
    // A one-time allowance never resets, and the module requires a zero base for it
    const resetBaseMinute =
      periodInMinutes === 0
        ? 0
        : firstPaymentMinute -
          Math.max(Math.ceil((firstPaymentMinute - latestBaseMinute) / periodInMinutes), 0) * periodInMinutes

    return this.#buildMultiSendPayload({
      networkId,
      safeAddress,
      ownerAddress,
      calls: [
        {
          to: allowanceModule,
          data: this.#allowanceModuleInterface.encodeFunctionData('addDelegate', [delegateAddress]),
        },
        {
          to: allowanceModule,
          data: this.#allowanceModuleInterface.encodeFunctionData('setAllowance', [
            delegateAddress,
            tokenAddress,
            BigInt(amount),
            periodInMinutes,
            resetBaseMinute,
          ]),
        },
      ],
    })
  }

  static buildEndSchedulePayload({
    networkId,
    safeAddress,
    ownerAddress,
    delegateAddress,
  }: {
    networkId: string
    safeAddress: string
    ownerAddress: string
    delegateAddress: string
  }): TEthereumScheduledPaymentsPayload {
    return this.#buildSafeTransactionPayload({
      safeAddress,
      ownerAddress,
      to: this.#getDeploymentOrThrow(networkId).allowanceModule,
      data: this.#allowanceModuleInterface.encodeFunctionData('removeDelegate', [delegateAddress, true]),
    })
  }

  static buildDepositPayload({
    safeAddress,
    tokenAddress,
    amount,
  }: {
    safeAddress: string
    tokenAddress: string
    amount: string
  }): TEthereumScheduledPaymentsPayload {
    if (tokenAddress === this.nativeTokenAddress) return { to: safeAddress, data: '0x', value: amount }

    return { to: tokenAddress, data: this.#erc20Interface.encodeFunctionData('transfer', [safeAddress, amount]) }
  }

  static buildWithdrawPayload({
    safeAddress,
    ownerAddress,
    tokenAddress,
    amount,
  }: {
    safeAddress: string
    ownerAddress: string
    tokenAddress: string
    amount: string
  }): TEthereumScheduledPaymentsPayload {
    return tokenAddress === this.nativeTokenAddress
      ? this.#buildSafeTransactionPayload({
          safeAddress,
          ownerAddress,
          to: ownerAddress,
          value: BigInt(amount),
          data: '0x',
        })
      : this.#buildSafeTransactionPayload({
          safeAddress,
          ownerAddress,
          to: tokenAddress,
          data: this.#erc20Interface.encodeFunctionData('transfer', [ownerAddress, amount]),
        })
  }

  static buildFundExecutorPayload({
    executorAddress,
    amount,
  }: {
    executorAddress: string
    amount: string
  }): TEthereumScheduledPaymentsPayload {
    return { to: executorAddress, data: '0x', value: ethers.parseEther(amount).toString() }
  }

  static deriveDelegateWallet(executorKey: string, delegateIndex: number): ethers.Wallet {
    return new ethers.Wallet(
      ethers.keccak256(
        ethers.solidityPacked(['bytes32', 'string', 'uint256'], [executorKey, 'neon-wallet:delegate', delegateIndex])
      )
    )
  }

  static async getAllowance({
    safeAddress,
    delegateAddress,
    tokenAddress,
    ...network
  }: TEthereumScheduledPaymentsHelperNetworkParams & {
    safeAddress: string
    delegateAddress: string
    tokenAddress: string
  }): Promise<TEthereumScheduledPaymentsAllowance> {
    const allowanceModule = new ethers.Contract(
      this.#getDeploymentOrThrow(network.networkId).allowanceModule,
      this.#allowanceModuleInterface,
      this.getProvider(network)
    )
    const [amount, spent, resetTimeMin, lastResetMin, nonce]: bigint[] = await allowanceModule.getTokenAllowance(
      safeAddress,
      delegateAddress,
      tokenAddress
    )

    return {
      amount,
      spent,
      resetTimeMin: Number(resetTimeMin),
      lastResetMin: Number(lastResetMin),
      nonce: Number(nonce),
    }
  }

  // The nonce starts at 1 when the allowance is set and increases on every transfer, even after the delegate is removed
  static getPaidCount(allowance: TEthereumScheduledPaymentsAllowance): number {
    return Math.max(allowance.nonce - 1, 0)
  }

  static getNextPaymentTimestamp(schedule: TEthereumScheduledPayment, paidCount: number): number | undefined {
    return schedule.paymentTimestamps[paidCount]
  }

  static isCompleted(schedule: TEthereumScheduledPayment, paidCount: number): boolean {
    return paidCount >= schedule.paymentTimestamps.length
  }

  static isDue(schedule: TEthereumScheduledPayment, paidCount: number, nowInSeconds = Date.now() / 1000): boolean {
    const nextPaymentTimestamp = this.getNextPaymentTimestamp(schedule, paidCount)

    return schedule.status === 'active' && nextPaymentTimestamp !== undefined && nextPaymentTimestamp <= nowInSeconds
  }

  // A due payment is late once the executor had some time to pay it (e.g. it failed for lack of balance)
  static isLate(schedule: TEthereumScheduledPayment, paidCount: number, nowInSeconds = Date.now() / 1000): boolean {
    const nextPaymentTimestamp = this.getNextPaymentTimestamp(schedule, paidCount)

    return (
      this.isDue(schedule, paidCount, nowInSeconds) &&
      nextPaymentTimestamp !== undefined &&
      nowInSeconds - nextPaymentTimestamp >= this.automaticExecutionGracePeriodInSeconds
    )
  }

  // Signed by the schedule delegate and sent by the executor. Resolves once mined.
  static async executePayment({
    safeAddress,
    executorKey,
    schedule,
    ...network
  }: TEthereumScheduledPaymentsHelperNetworkParams & {
    safeAddress: string
    executorKey: string
    schedule: TEthereumScheduledPayment
  }): Promise<string> {
    const provider = this.getProvider(network)
    const executor = new ethers.Wallet(executorKey, provider)
    const delegate = this.deriveDelegateWallet(executorKey, schedule.delegateIndex)

    if (delegate.address !== schedule.delegateAddress) throw new Error('Invalid delegate key')

    const allowanceModule = new ethers.Contract(
      this.#getDeploymentOrThrow(network.networkId).allowanceModule,
      this.#allowanceModuleInterface,
      executor
    )
    const tokenAddress = this.getTokenAddress(schedule.token)
    const { nonce } = await this.getAllowance({
      ...network,
      safeAddress,
      delegateAddress: delegate.address,
      tokenAddress,
    })
    const transferHash: string = await allowanceModule.generateTransferHash(
      safeAddress,
      tokenAddress,
      schedule.receiver,
      BigInt(schedule.amount),
      ethers.ZeroAddress,
      0,
      nonce
    )

    const signature = delegate.signingKey.sign(transferHash).serialized

    const transaction: ethers.TransactionResponse = await allowanceModule.executeAllowanceTransfer(
      safeAddress,
      tokenAddress,
      schedule.receiver,
      BigInt(schedule.amount),
      ethers.ZeroAddress,
      0,
      delegate.address,
      signature
    )

    await this.waitForTransaction({ ...network, hash: transaction.hash })

    return transaction.hash
  }

  static async waitForTransaction({
    hash,
    ...network
  }: TEthereumScheduledPaymentsHelperNetworkParams & { hash: string }): Promise<void> {
    const receipt = await this.getProvider(network).waitForTransaction(hash, 1, 3 * 60_000)

    if (!receipt) throw new Error(`Transaction ${hash} was not confirmed in time`)

    if (receipt.status !== 1) throw new Error(`Transaction ${hash} failed`)
  }

  static async getBalance({
    address,
    tokenAddress,
    ...network
  }: TEthereumScheduledPaymentsHelperNetworkParams & { address: string; tokenAddress: string }): Promise<bigint> {
    const provider = this.getProvider(network)

    if (tokenAddress === this.nativeTokenAddress) return provider.getBalance(address)

    return new ethers.Contract(tokenAddress, this.#erc20Interface, provider).balanceOf(address)
  }

  static isExecutorBalanceLow(networkId: string, rawBalance: bigint): boolean {
    return rawBalance < ethers.parseEther(this.getExecutorAmounts(networkId).minimumBalance)
  }

  static getFailureReason(error: unknown): 'executorBalance' | 'safeBalance' | 'periodLimit' | undefined {
    const message = error instanceof Error ? error.message : String(error)

    return (
      match(message)
        .when(
          value => /insufficient funds/i.test(value),
          () => 'executorBalance' as const
        )
        .when(
          value => /Could not execute token transfer|Could not execute ether transfer/i.test(value),
          () => 'safeBalance' as const
        )
        // The payment of the current period was already made (e.g. a late payment that moved to the next period)
        .when(
          value => /newSpent > allowance\.spent/.test(value),
          () => 'periodLimit' as const
        )
        .otherwise(() => undefined)
    )
  }
}
