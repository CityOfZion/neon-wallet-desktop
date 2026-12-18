import { createListenerMiddleware } from '@reduxjs/toolkit'
import { REHYDRATE } from 'redux-persist'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'

import type { TRootState } from '@renderer/types/redux'
import type { TNetworkProfile } from '@shared/types/store'

import { settingsReducerActions } from '../reducers/settings'

export function getNetworkMiddleware() {
  const networkListenerMiddleware = createListenerMiddleware()
  const services = Object.values(BlockchainServiceHelper.bsAggregator.blockchainServicesByName)

  networkListenerMiddleware.startListening({
    predicate: action =>
      settingsReducerActions.setSelectNetworkProfile.match(action) ||
      settingsReducerActions.saveNetworkProfile.match(action) ||
      settingsReducerActions.editNetworkProfile.match(action) ||
      settingsReducerActions.deleteNetworkProfile.match(action) ||
      settingsReducerActions.saveCustomNetwork.match(action) ||
      settingsReducerActions.deleteCustomNetwork.match(action) ||
      (action.type === REHYDRATE && action.key === 'settingsReducer'),
    effect: (_action, listenerApi) => {
      const state = listenerApi.getState() as TRootState

      const selectedNetworkProfile = state.settings?.data?.selectedNetworkProfile
      if (!selectedNetworkProfile) return

      const fixedNetworkByBlockchain: Partial<TNetworkProfile['networkByBlockchain']> = {}

      services.forEach(service => {
        const network = selectedNetworkProfile.networkByBlockchain[service.name]

        try {
          service.setNetwork(network)
        } catch (error) {
          // An outdated stored URL would silently leave the service on mainnet, so the network's current URL is used
          LoggerHelper.warn(error, { where: 'networkMiddleware', operation: `setNetwork:${service.name}` })

          const fallbackNetwork = service.availableNetworks.find(({ id }) => id === network?.id)
          if (!fallbackNetwork) return

          try {
            service.setNetwork(fallbackNetwork)
            fixedNetworkByBlockchain[service.name] = fallbackNetwork
          } catch (fallbackError) {
            LoggerHelper.error(fallbackError, { where: 'networkMiddleware', operation: `fallback:${service.name}` })
          }
        }
      })

      if (Object.keys(fixedNetworkByBlockchain).length === 0) return

      // Saves the fixed networks in the profile, so the settings show the network in use and the fix happens only once
      listenerApi.dispatch(
        settingsReducerActions.saveNetworkProfile({
          ...selectedNetworkProfile,
          networkByBlockchain: { ...selectedNetworkProfile.networkByBlockchain, ...fixedNetworkByBlockchain },
        })
      )
    },
  })

  return networkListenerMiddleware.middleware
}
