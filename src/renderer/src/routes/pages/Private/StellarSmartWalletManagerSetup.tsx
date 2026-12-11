import { useEffect, useRef } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { LoggerHelper } from '@renderer/helpers/LoggerHelper'
import { StellarScheduledPaymentsHelper } from '@renderer/helpers/StellarScheduledPaymentsHelper'
import { StellarSmartWalletHelper } from '@renderer/helpers/StellarSmartWalletHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { ToastHelper } from '@renderer/helpers/ToastHelper'

import { useLoginSessionSelector, useStellarSmartWalletsSelector } from '@renderer/hooks/useAuthSelector'
import { useSelectedNetworkByBlockchainSelector } from '@renderer/hooks/useSettingsSelector'
import { buildStellarQueryKey } from '@renderer/hooks/useStellarScheduledPayments'

import type { TStellarSmartWallet } from '@shared/types/store'

const CHECK_INTERVAL_IN_MS = 30_000

// A payment that failed (e.g. insufficient balance or spending limit reached) is retried later, not every check
const RETRY_AFTER_FAILURE_IN_MS = 10 * 60_000

// Only the executor key is used, so no signature is requested from the user
const StellarSmartWalletManagerSetup = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'stellarScheduledPayments.automaticExecution' })
  const { t: tContractErrors } = useTranslation('hooks', {
    keyPrefix: 'useStellarScheduledPaymentsMutation.contractErrors',
  })
  const queryClient = useQueryClient()
  const { stellarSmartWalletsRef } = useStellarSmartWalletsSelector()
  const { loginSessionRef } = useLoginSessionSelector()
  const { networkByBlockchainRef } = useSelectedNetworkByBlockchainSelector()

  const isRunningRef = useRef(false)
  const failedAtByAgreementKeyRef = useRef(new Map<string, number>())

  useEffect(() => {
    const buildFailureMessage = (error: unknown, messageParams: { amount: string; receiver: string }) => {
      const message = error instanceof Error ? error.message : String(error)
      const contractErrorKey = StellarScheduledPaymentsHelper.getContractErrorKey(error)

      if (contractErrorKey) {
        return t('contractErrorMessage', { ...messageParams, reason: tContractErrors(contractErrorKey) })
      }

      // The executor pays the fees, so its balance can't cover the reserve plus the fee
      if (/txInsufficientBalance|txInsufficientFee/.test(message))
        return t('executorBalanceErrorMessage', messageParams)

      return t('errorMessage', messageParams)
    }

    const executeDuePayments = async (smartWallet: TStellarSmartWallet, encryptedPassword: string) => {
      const { networkId, address } = smartWallet
      const agreements = await StellarScheduledPaymentsHelper.getAgreements({ networkId, payerAddress: address })
      const now = Date.now()

      const dueAgreements = agreements.filter(agreement => {
        const failedAt = failedAtByAgreementKeyRef.current.get(`${address}:${agreement.id}`)

        return (
          StellarScheduledPaymentsHelper.isDue(agreement) && (!failedAt || now - failedAt > RETRY_AFTER_FAILURE_IN_MS)
        )
      })

      if (dueAgreements.length === 0) return

      const executorKey = await window.api.sendAsync('encryption:decryptBasedEncryptedSecret', {
        value: smartWallet.encryptedExecutorKey,
        encryptedSecret: encryptedPassword,
      })

      for (const agreement of dueAgreements) {
        const agreementKey = `${address}:${agreement.id}`
        const messageParams = {
          amount: StellarScheduledPaymentsHelper.formatRawAmount(agreement.flatAmount),
          receiver: StringHelper.truncateMiddle(agreement.receiver, 12),
        }

        try {
          await StellarSmartWalletHelper.executeDuePayment({ smartWallet, executorKey, agreement })

          failedAtByAgreementKeyRef.current.delete(agreementKey)

          ToastHelper.success({ message: t('successMessage', messageParams) })
        } catch (error) {
          LoggerHelper.error(error, { where: 'StellarSmartWalletManagerSetup', operation: 'executeDuePayment' })

          // Retries of the same payment fail silently, so the user is warned once
          if (!failedAtByAgreementKeyRef.current.has(agreementKey)) {
            ToastHelper.error({ message: buildFailureMessage(error, messageParams), duration: 12000 })
          }

          failedAtByAgreementKeyRef.current.set(agreementKey, Date.now())
        }
      }

      queryClient.invalidateQueries({
        queryKey: buildStellarQueryKey('stellar-scheduled-payments', networkId, address),
      })
      queryClient.invalidateQueries({ queryKey: buildStellarQueryKey('stellar-smart-wallet', networkId, address) })
    }

    const check = async () => {
      const loginSession = loginSessionRef.current
      const networkId = networkByBlockchainRef.current.stellar.id

      if (
        isRunningRef.current ||
        loginSession?.type !== 'password' ||
        !StellarSmartWalletHelper.isNetworkSupported(networkId)
      ) {
        return
      }

      isRunningRef.current = true

      try {
        const smartWallets = stellarSmartWalletsRef.current.filter(
          wallet => wallet.networkId === networkId && wallet.scheduledPaymentsRuleId !== undefined
        )

        for (const smartWallet of smartWallets) {
          try {
            await executeDuePayments(smartWallet, loginSession.encryptedPassword)
          } catch (error) {
            LoggerHelper.error(error, { where: 'StellarSmartWalletManagerSetup', operation: 'check' })
          }
        }
      } finally {
        isRunningRef.current = false
      }
    }

    check()

    const interval = setInterval(check, CHECK_INTERVAL_IN_MS)

    return () => clearInterval(interval)
  }, [loginSessionRef, networkByBlockchainRef, queryClient, stellarSmartWalletsRef, t, tContractErrors])

  return null
}

export default StellarSmartWalletManagerSetup
