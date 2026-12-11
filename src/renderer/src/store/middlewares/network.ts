import { createListenerMiddleware } from '@reduxjs/toolkit'
import { REHYDRATE } from 'redux-persist'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'
import { LoggerHelper } from '@renderer/helpers/LoggerHelper'

import type { TRootState } from '@renderer/types/redux'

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

      services.forEach(service => {
        const network = selectedNetworkProfile.networkByBlockchain[service.name]

        try {
          service.setNetwork(network)
        } catch (error) {
          // A stored network can be rejected when its URL is outdated (e.g. a default network URL changed in a
          // library update). Without a fallback the service would silently stay on its default network (mainnet)
          // while the app shows the selected one, so the same network with its current URL is used instead.
          LoggerHelper.error(error, { where: 'networkMiddleware', operation: `setNetwork:${service.name}` })

          const fallbackNetwork = service.availableNetworks.find(({ id }) => id === network?.id)
          if (!fallbackNetwork) return

          try {
            service.setNetwork(fallbackNetwork)
          } catch (fallbackError) {
            LoggerHelper.error(fallbackError, { where: 'networkMiddleware', operation: `fallback:${service.name}` })
          }
        }
      })
    },
  })

  return networkListenerMiddleware.middleware
}
