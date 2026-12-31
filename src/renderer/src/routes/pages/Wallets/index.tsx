import { cloneElement, Fragment, useLayoutEffect } from 'react'

import { hasNft, hasWalletConnect } from '@cityofzion/blockchain-service'
import isEqual from 'lodash/isEqual'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { type Location, useLocation, useNavigate, useOutlet } from 'react-router'

import { ActionPopover } from '@renderer/components/ActionPopover'
import { BlockchainIcon } from '@renderer/components/BlockchainIcon'
import { Button } from '@renderer/components/Button'
import { CommonScreenActions } from '@renderer/components/CommonScreenActions'
import { DisconnectedHardwareWalletTooltip } from '@renderer/components/DisconnectedHardwareWalletTooltip'
import { IconButton } from '@renderer/components/IconButton'
import { MenuLink } from '@renderer/components/MenuLink'
import { RefreshAction } from '@renderer/components/RefreshAction'
import { Separator } from '@renderer/components/Separator'
import { Tooltip } from '@renderer/components/Tooltip'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { ClipboardHelper } from '@renderer/helpers/ClipboardHelper'
import { SkinHelper } from '@renderer/helpers/SkinHelper'
import { StringHelper } from '@renderer/helpers/StringHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'

import {
  useAccountsMapSelector,
  useIsDisconnectedHardwareWalletAccountSelector,
  useIsHardwareWalletSelector,
} from '@renderer/hooks/useAccountSelector'
import { useLoginSessionSelector } from '@renderer/hooks/useAuthSelector'
import { useBridgeNeo3NeoXValidations } from '@renderer/hooks/useBridgeNeo3NeoXValidations'
import { useModalNavigate } from '@renderer/hooks/useModalRouter'
import { useAppDispatch } from '@renderer/hooks/useRedux'
import { useSelectedAccountSelector, useSelectedWalletSelector } from '@renderer/hooks/useSettingsSelector'
import { useWalletsMapSelector, useWalletsSelector } from '@renderer/hooks/useWalletSelector'

import { MainLayout } from '@renderer/layouts/Main'

import MdAdd from '@renderer/assets/images/md-add.svg?react'
import MdOutlineContentCopy from '@renderer/assets/images/md-outline-content-copy.svg?react'
import TbChartBarPopular from '@renderer/assets/images/tb-chart-bar-popular.svg?react'
import TbDotsVertical from '@renderer/assets/images/tb-dots-vertical.svg?react'
import TbFileExport from '@renderer/assets/images/tb-file-export.svg?react'
import TbPencil from '@renderer/assets/images/tb-pencil.svg?react'
import TbReplace2 from '@renderer/assets/images/tb-replace-2.svg?react'
import TbShieldCheck from '@renderer/assets/images/tb-shield-check.svg?react'
import TbUpload from '@renderer/assets/images/tb-upload.svg?react'

import { settingsReducerActions } from '@renderer/store/reducers/settings'
import { SharedAccountHelper } from '@shared/helpers/SharedAccountHelper'
import { TAccount, TWallet } from '@shared/types/store'

import { AccountList } from './AccountList'
import { HardwareWalletBadge } from './HardwareWalletBadge'
import { PanelTransition } from './PanelTransition'
import { WalletsSelect } from './WalletsSelect'

type TLocationState = {
  account?: TAccount
}

const WalletsPage = () => {
  const { t } = useTranslation('pages', { keyPrefix: 'wallets' })
  const { t: tCommonBlockchain } = useTranslation('common', { keyPrefix: 'blockchain' })
  const { wallets } = useWalletsSelector()
  const { modalNavigate, modalNavigateWrapper } = useModalNavigate()
  const { loginSession } = useLoginSessionSelector()
  const { selectedWallet } = useSelectedWalletSelector()
  const { selectedAccount } = useSelectedAccountSelector()
  const { isHardwareWallet } = useIsHardwareWalletSelector(selectedWallet)
  const { isDisconnectedHardwareWalletAccount } = useIsDisconnectedHardwareWalletAccountSelector(selectedAccount)
  const { canAccountBridge } = useBridgeNeo3NeoXValidations(selectedAccount)
  const { accountsMapRef } = useAccountsMapSelector()
  const { walletsMapRef } = useWalletsMapSelector()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const location = useLocation() as Location<TLocationState>
  const outlet = useOutlet({ account: selectedAccount })

  const service = selectedAccount
    ? BlockchainServiceHelper.bsAggregator.blockchainServicesByName[selectedAccount.blockchain]
    : undefined

  const menuLayoutId = `wallets-menu-link-${selectedAccount?.id}`
  const accountSkinColor = selectedAccount ? SkinHelper.getAccountSkinColor(selectedAccount) : undefined
  const isKeyLoginSession = loginSession?.type === 'key'

  const hasNftsMenuItem = !!service && hasNft(service)

  const hasConnectionsMenuItem =
    !!service && hasWalletConnect(service) && (selectedAccount?.type !== 'watch' || isHardwareWallet)

  const handleSelectAccount = (selected: TAccount) => {
    navigate(location.pathname, { state: { account: selected } })
  }

  const handleSelectWallet = (selected: TWallet) => {
    navigate(location.pathname, { state: { account: selected.accounts[0] } })
  }

  const handleExportMnemonic = () => {
    modalNavigate('confirm-password-export', {
      state: {
        title: t('exportWalletTitle'),
        icon: <TbFileExport aria-hidden />,
        onSubmitPassword: () =>
          modalNavigate('export-mnemonic', {
            state: {
              wallet: selectedWallet!,
            },
            replace: true,
          }),
      },
    })
  }

  const handleExportKey = () => {
    modalNavigate('confirm-password-export', {
      state: {
        title: t('exportKeyTitle'),
        icon: <TbUpload aria-hidden />,
        onSubmitPassword: () =>
          modalNavigate('export-key', {
            state: {
              account: selectedAccount!,
            },
            replace: true,
          }),
      },
    })
  }

  const handleGoToNeo3Vote = () => {
    if (selectedAccount!.blockchain !== 'neo3') return
    navigate('/neo3-vote', { state: { defaultNeo3Account: selectedAccount } })
  }

  const handleNeo3NeoXBridge = () => {
    navigate('/neo3-neoX-bridge', { state: { account: selectedAccount } })
  }

  const handleGoToManageTrustlines = () => {
    if (!selectedAccount || selectedAccount.blockchain !== 'stellar') return
    modalNavigate('stellar-trustlines', { state: { stellarAccount: selectedAccount } })
  }

  useLayoutEffect(() => {
    const stateAccount = location.state?.account

    const getNextSelectedWallet = () => {
      const firstWallet = wallets[0]

      if (stateAccount) {
        return walletsMapRef.current.get(stateAccount.idWallet) || firstWallet
      }

      if (selectedWallet) {
        return walletsMapRef.current.get(selectedWallet.id) || firstWallet
      }

      return firstWallet
    }

    const getNextSelectedAccount = (nextSelectedWallet: TWallet) => {
      const firstAccount = nextSelectedWallet.accounts[0]

      if (stateAccount?.idWallet === nextSelectedWallet.id) {
        return accountsMapRef.current.get(SharedAccountHelper.buildAccountKey(stateAccount)) || firstAccount
      }

      if (selectedAccount?.idWallet === nextSelectedWallet.id) {
        return accountsMapRef.current.get(SharedAccountHelper.buildAccountKey(selectedAccount)) || firstAccount
      }

      return firstAccount
    }

    const nextSelectedWallet = getNextSelectedWallet()
    const nextSelectedAccount = getNextSelectedAccount(nextSelectedWallet)

    if (!isEqual(selectedWallet, nextSelectedWallet)) {
      dispatch(settingsReducerActions.setSelectedWallet(nextSelectedWallet))
    }

    if (!isEqual(selectedAccount, nextSelectedAccount)) {
      dispatch(settingsReducerActions.setSelectedAccount(nextSelectedAccount))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets, location.state])

  useLayoutEffect(() => {
    const shouldLeaveNfts = !hasNftsMenuItem && location.pathname.startsWith('/wallets/nfts')
    const shouldLeaveConnections = !hasConnectionsMenuItem && location.pathname.startsWith('/wallets/connections')

    if (shouldLeaveNfts || shouldLeaveConnections) {
      navigate('/wallets/overview', { replace: true, state: { account: selectedAccount } })
    }
  }, [hasNftsMenuItem, hasConnectionsMenuItem, navigate, location.pathname, selectedAccount])

  return (
    <MainLayout
      heading={
        <div className="flex items-center gap-x-2">
          <WalletsSelect wallets={wallets} value={selectedWallet} onSelect={handleSelectWallet} />
          <HardwareWalletBadge />
        </div>
      }
      rightComponent={
        <CommonScreenActions>
          <ActionPopover.Item
            label={t('editWalletButtonLabel')}
            colorSchema="white"
            actionPopoverItemType="button"
            leftIcon={<TbPencil aria-hidden className="text-neon" />}
            onClick={modalNavigateWrapper('edit-wallet', { state: { wallet: selectedWallet! } })}
          />

          <ActionPopover.Separator />

          {selectedWallet?.type === 'standard' && selectedWallet?.encryptedMnemonic && !isKeyLoginSession && (
            <Fragment>
              <ActionPopover.Item
                label={t('exportButtonLabel')}
                colorSchema="white"
                actionPopoverItemType="button"
                leftIcon={<TbFileExport aria-hidden className="text-neon" />}
                onClick={handleExportMnemonic}
              />

              <ActionPopover.Separator />
            </Fragment>
          )}
        </CommonScreenActions>
      }
      {...TestHelper.buildTestObject('wallets-screen')}
    >
      {selectedWallet && selectedAccount && service && (
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            key={selectedWallet.id}
            className="flex min-h-0 grow gap-x-3"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.1 }}
          >
            <section
              key={selectedWallet.id}
              className="flex w-full max-w-46.5 min-w-46.5 flex-col rounded-sm border border-gray-300/10 bg-gray-800 drop-shadow-lg"
            >
              <header className="flex h-12 shrink-0 items-center justify-between gap-x-1 px-4">
                <h2 className="truncate text-sm">{t('accounts')}</h2>
              </header>

              <main className="flex min-h-0 w-full grow flex-col items-center">
                <Separator />

                <AccountList
                  selectedWallet={selectedWallet}
                  onSelect={handleSelectAccount}
                  selectedAccount={selectedAccount}
                />
              </main>

              {(selectedWallet.encryptedMnemonic || isHardwareWallet) && (
                <footer className="flex flex-col gap-4 pb-5">
                  <Separator />

                  <div className="px-4">
                    <DisconnectedHardwareWalletTooltip
                      account={selectedAccount}
                      contentProps={{ side: 'top', className: 'max-w-32' }}
                    >
                      <Button
                        label={t('addAccountButtonLabel')}
                        variant="outlined"
                        className="w-full"
                        flat
                        disabled={isDisconnectedHardwareWalletAccount}
                        iconsOnEdge={false}
                        leftIcon={<MdAdd aria-hidden />}
                        onClick={modalNavigateWrapper('persist-account', { state: { wallet: selectedWallet } })}
                      />
                    </DisconnectedHardwareWalletTooltip>
                  </div>
                </footer>
              )}
            </section>

            <div className="relative flex min-h-0 w-full">
              <AnimatePresence mode="popLayout" initial={false}>
                <PanelTransition
                  key={selectedAccount.id}
                  className="flex flex-col rounded-sm border border-gray-300/10 bg-gray-800"
                >
                  <header className="flex h-12 w-full shrink-0 items-center justify-between gap-x-8 px-5">
                    <div className="flex min-w-0 items-center gap-x-4 text-sm">
                      <h1 className="min-w-0 truncate text-white">{selectedAccount.name}</h1>
                      <p className="flex shrink-0 items-center gap-x-1 text-gray-100">
                        <BlockchainIcon
                          blockchain={selectedAccount.blockchain}
                          className="min-size-3.5 max-size-3.5 size-3.5 text-current"
                        />
                        {tCommonBlockchain(selectedAccount.blockchain)}
                      </p>
                      <div className="flex shrink-0 items-center gap-x-1">
                        <p className="text-gray-300">{t('address')}</p>
                        <Tooltip title={selectedAccount.address}>
                          <p className="text-gray-100">{StringHelper.truncateMiddle(selectedAccount.address, 8)}</p>
                        </Tooltip>
                        <Tooltip title={t('copyAddressButtonLabel')}>
                          <IconButton
                            aria-label={t('copyAddressButtonLabel')}
                            colorSchema="neon"
                            compacted
                            icon={<MdOutlineContentCopy aria-hidden />}
                            onClick={ClipboardHelper.write.bind(null, selectedAccount.address)}
                          />
                        </Tooltip>
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      <RefreshAction />

                      <ActionPopover.Root>
                        <Tooltip title={t('actionsButtonLabel')}>
                          <ActionPopover.Trigger asChild>
                            <IconButton
                              aria-label={t('actionsButtonLabel')}
                              icon={<TbDotsVertical aria-hidden />}
                              size="md"
                              compacted
                            />
                          </ActionPopover.Trigger>
                        </Tooltip>

                        <ActionPopover.Content
                          className="w-36 max-w-36 min-w-36"
                          side="bottom"
                          sideOffset={-8}
                          align="end"
                        >
                          <ActionPopover.Item
                            label={t('editAccountButton')}
                            colorSchema="white"
                            leftIcon={<TbPencil aria-hidden className="text-neon" />}
                            onClick={modalNavigateWrapper('persist-account', { state: { account: selectedAccount } })}
                          />

                          {selectedAccount.type === 'standard' &&
                            !!selectedAccount.encryptedKey &&
                            !isKeyLoginSession && (
                              <ActionPopover.Item
                                label={t('exportKeyButtonLabel')}
                                colorSchema="white"
                                leftIcon={<TbUpload aria-hidden className="text-neon" />}
                                onClick={handleExportKey}
                              />
                            )}

                          {canAccountBridge && (
                            <DisconnectedHardwareWalletTooltip account={selectedAccount}>
                              <ActionPopover.Item
                                label={t('neo3NeoXBridgeButtonLabel')}
                                colorSchema="white"
                                disabled={isDisconnectedHardwareWalletAccount}
                                leftIcon={<TbReplace2 aria-hidden className="text-neon" />}
                                onClick={handleNeo3NeoXBridge}
                              />
                            </DisconnectedHardwareWalletTooltip>
                          )}

                          {selectedAccount.blockchain === 'neo3' && (
                            <ActionPopover.Item
                              label={t('neo3VoteButtonLabel')}
                              colorSchema="white"
                              leftIcon={<TbChartBarPopular aria-hidden className="text-neon" />}
                              onClick={handleGoToNeo3Vote}
                            />
                          )}

                          {selectedAccount.blockchain === 'stellar' && (
                            <ActionPopover.Item
                              label={t('stellarTrustlinesButtonLabel')}
                              colorSchema="white"
                              leftIcon={<TbShieldCheck aria-hidden className="text-neon" />}
                              onClick={handleGoToManageTrustlines}
                            />
                          )}
                        </ActionPopover.Content>
                      </ActionPopover.Root>
                    </div>
                  </header>

                  <div className="flex h-full min-h-0 bg-gray-900/30">
                    <ul className="w-46 max-w-46 min-w-46 border-r border-gray-300/30">
                      <li>
                        <MenuLink
                          layoutId={menuLayoutId}
                          indicatorClassName={accountSkinColor}
                          to="/wallets/overview"
                          state={{ account: selectedAccount }}
                        >
                          {t('accountOverview.title')}
                        </MenuLink>
                      </li>

                      <li>
                        <Separator containerClassName="px-3" />

                        <MenuLink
                          layoutId={menuLayoutId}
                          indicatorClassName={accountSkinColor}
                          to="/wallets/tokens"
                          state={{ account: selectedAccount }}
                        >
                          {t('accountTokensList.title')}
                        </MenuLink>
                      </li>

                      {hasNftsMenuItem && (
                        <li>
                          <Separator containerClassName="px-3" />

                          <MenuLink
                            layoutId={menuLayoutId}
                            indicatorClassName={accountSkinColor}
                            to="/wallets/nfts"
                            state={{ account: selectedAccount }}
                          >
                            {t('accountNftList.title')}
                          </MenuLink>
                        </li>
                      )}

                      <li>
                        <Separator containerClassName="px-3" />

                        <MenuLink
                          layoutId={menuLayoutId}
                          indicatorClassName={accountSkinColor}
                          to="/wallets/transactions"
                          state={{ account: selectedAccount }}
                        >
                          {t('accountTransactionsList.title')}
                        </MenuLink>
                      </li>

                      {hasConnectionsMenuItem && (
                        <li>
                          <Separator containerClassName="px-3" />

                          <MenuLink
                            layoutId={menuLayoutId}
                            indicatorClassName={accountSkinColor}
                            to="/wallets/connections"
                            state={{ account: selectedAccount }}
                          >
                            {t('accountConnections.title')}
                          </MenuLink>
                        </li>
                      )}
                    </ul>

                    <AnimatePresence mode="wait">
                      <motion.div
                        key={location.pathname}
                        initial={{ opacity: 0, x: 5 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 5 }}
                        transition={{ duration: 0.1 }}
                        className="flex size-full min-w-0 flex-col"
                      >
                        {outlet && cloneElement(outlet)}
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </PanelTransition>
              </AnimatePresence>
            </div>
          </motion.div>
        </AnimatePresence>
      )}
    </MainLayout>
  )
}

export default WalletsPage
