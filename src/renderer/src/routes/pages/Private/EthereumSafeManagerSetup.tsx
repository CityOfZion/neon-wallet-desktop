import { useEffect, useRef } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { EthereumScheduledPaymentsHelper } from '@renderer/helpers/EthereumScheduledPaymentsHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import {
  useEthereumSafesSelector,
  useEthereumScheduledPaymentsSelector,
  useLoginSessionSelector,
} from '@renderer/hooks/useAuthSelector'
import { buildEthereumNetworkParams, buildEthereumSafeQueryKey } from '@renderer/hooks/useEthereumScheduledPayments'
import { useAppDispatch } from '@renderer/hooks/useRedux'
import { useSelectedNetworkByBlockchainSelector } from '@renderer/hooks/useSettingsSelector'

import { authReducerActions } from '@renderer/store/reducers/auth'
import type {
  TEthereumScheduledPaymentsBlockchain,
  TEthereumScheduledPaymentsHelperNetworkParams,
} from '@shared/types/helpers'
import type { TEthereumSafe, TEthereumScheduledPayment } from '@shared/types/store'

const CHECK_INTERVAL_IN_MS = 30_000

const BLOCKCHAINS: TEthereumScheduledPaymentsBlockchain[] = ['ethereum', 'neox']

// A payment that failed (e.g. not enough balance in the Safe) is retried later, not every check
const RETRY_AFTER_FAILURE_IN_MS = 10 * 60_000

// Only the executor and delegate keys are used, so no signature is requested from the user
const EthereumSafeManagerSetup = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.ethereum.automaticExecution' })
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const { ethereumSafesRef } = useEthereumSafesSelector()
  const { ethereumScheduledPaymentsRef } = useEthereumScheduledPaymentsSelector()
  const { loginSessionRef } = useLoginSessionSelector()
  const { networkByBlockchainRef } = useSelectedNetworkByBlockchainSelector()

  const isRunningRef = useRef(false)
  const failedAtByScheduledPaymentIdRef = useRef(new Map<string, number>())

  useEffect(() => {
    const buildFailureMessage = (
      error: unknown,
      messageParams: { amount: string; receiver: string; symbol: string }
    ) => {
      const reason = EthereumScheduledPaymentsHelper.getFailureReason(error)

      return reason ? t(`errorMessages.${reason}`, messageParams) : t('errorMessages.generic', messageParams)
    }

    const executeDuePayments = async (
      safe: TEthereumSafe,
      network: TEthereumScheduledPaymentsHelperNetworkParams,
      encryptedPassword: string
    ) => {
      const now = Date.now()
      const scheduledPayments = ethereumScheduledPaymentsRef.current.filter(
        scheduledPayment =>
          scheduledPayment.safeAddress === safe.address &&
          scheduledPayment.networkId === safe.networkId &&
          scheduledPayment.status === 'active'
      )

      // The number of payments made is read from the chain, so payments made elsewhere are never repeated
      const dueScheduledPayments: { scheduledPayment: TEthereumScheduledPayment; paidCount: number }[] = []

      for (const scheduledPayment of scheduledPayments) {
        const failedAt = failedAtByScheduledPaymentIdRef.current.get(scheduledPayment.id)

        if (failedAt && now - failedAt <= RETRY_AFTER_FAILURE_IN_MS) continue

        const allowance = await EthereumScheduledPaymentsHelper.getAllowance({
          ...network,
          safeAddress: safe.address,
          delegateAddress: scheduledPayment.delegateAddress,
          tokenAddress: EthereumScheduledPaymentsHelper.getTokenAddress(scheduledPayment.token),
        })
        const paidCount = EthereumScheduledPaymentsHelper.getPaidCount(allowance)

        if (EthereumScheduledPaymentsHelper.isDue(scheduledPayment, paidCount)) {
          dueScheduledPayments.push({ scheduledPayment, paidCount })
        }
      }

      if (dueScheduledPayments.length === 0) return

      const executorKey = await window.api.sendAsync('encryption:decryptBasedEncryptedSecret', {
        value: safe.encryptedExecutorKey,
        encryptedSecret: encryptedPassword,
      })

      for (const { scheduledPayment, paidCount } of dueScheduledPayments) {
        const messageParams = {
          amount: `${EthereumScheduledPaymentsHelper.formatRawAmount(
            scheduledPayment.amount,
            scheduledPayment.token.decimals
          )} ${scheduledPayment.token.symbol}`,
          receiver: StringHelper.truncateMiddle(scheduledPayment.receiver, 12),
          symbol: EthereumScheduledPaymentsHelper.getNativeTokenSymbol(safe.networkId),
        }

        try {
          const hash = await EthereumScheduledPaymentsHelper.executePayment({
            ...network,
            safeAddress: safe.address,
            executorKey,
            schedule: scheduledPayment,
          })

          failedAtByScheduledPaymentIdRef.current.delete(scheduledPayment.id)

          // Read again, since the schedule may have changed (e.g. paused) while the payment was being made
          const currentScheduledPayment =
            ethereumScheduledPaymentsRef.current.find(({ id }) => id === scheduledPayment.id) ?? scheduledPayment

          dispatch(
            authReducerActions.saveEthereumScheduledPayment({
              ...currentScheduledPayment,
              payments: [
                ...currentScheduledPayment.payments,
                { index: paidCount, hash, timestamp: Math.floor(Date.now() / 1000) },
              ],
            })
          )

          ToastHelper.success({ message: t('successMessage', messageParams) })
        } catch (error) {
          LoggerHelper.error(error, { where: 'EthereumSafeManagerSetup', operation: 'executePayment' })

          // Retries of the same payment fail silently, so the user is warned once
          if (!failedAtByScheduledPaymentIdRef.current.has(scheduledPayment.id)) {
            ToastHelper.error({ message: buildFailureMessage(error, messageParams), duration: 12000 })
          }

          failedAtByScheduledPaymentIdRef.current.set(scheduledPayment.id, Date.now())
        }
      }

      queryClient.invalidateQueries({ queryKey: buildEthereumSafeQueryKey(safe.networkId, safe.address) })
    }

    const check = async () => {
      const loginSession = loginSessionRef.current

      if (isRunningRef.current || loginSession?.type !== 'password') return

      isRunningRef.current = true

      try {
        for (const blockchain of BLOCKCHAINS) {
          const network = buildEthereumNetworkParams(networkByBlockchainRef.current[blockchain])

          if (!EthereumScheduledPaymentsHelper.isNetworkSupported(network.networkId)) continue

          const safes = ethereumSafesRef.current.filter(({ networkId }) => networkId === network.networkId)

          for (const safe of safes) {
            try {
              await executeDuePayments(safe, network, loginSession.encryptedPassword)
            } catch (error) {
              LoggerHelper.error(error, { where: 'EthereumSafeManagerSetup', operation: 'check' })
            }
          }
        }
      } finally {
        isRunningRef.current = false
      }
    }

    check()

    const interval = setInterval(check, CHECK_INTERVAL_IN_MS)

    return () => clearInterval(interval)
  }, [
    dispatch,
    ethereumSafesRef,
    ethereumScheduledPaymentsRef,
    loginSessionRef,
    networkByBlockchainRef,
    queryClient,
    t,
  ])

  return null
}

export default EthereumSafeManagerSetup
