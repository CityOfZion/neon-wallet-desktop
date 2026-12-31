import type { TBSServiceName } from '@cityofzion/bs-multichain'

import { BlockchainServiceHelper } from '@renderer/helpers/BlockchainServiceHelper'

import type { THiddenTokenByBlockchain } from '@shared/types/store'

// TODO: Remove swap records from storage in the next version (https://app.clickup.com/t/17twvjx2xgh)
export function getUtilityMigrations() {
  return {
    0: (state: any) => {
      const authStore = window.localStorage.getItem('persist:authReducer')
      const settingsStore = window.localStorage.getItem('persist:settingsReducer')

      if (!authStore || !settingsStore) return state

      const authStoreJSON = JSON.parse(authStore)
      const swapRecords = JSON.parse(authStoreJSON.data).swapRecords || []

      const settingsStoreJSON = JSON.parse(settingsStore)
      const unlockedSkinIds = JSON.parse(settingsStoreJSON.data).unlockedSkinIds || []

      return {
        ...state,
        data: {
          ...state.data,
          swapRecords,
          unlockedSkinIds,
        },
      }
    },
    1: (state: any) => {
      const hiddenTokensByBlockchain = Object.entries(state.data.hiddenTokensByBlockchain || {}).reduce(
        (previous, actual) => {
          const blockchain = actual[0] as TBSServiceName
          const tokens = actual[1] as string[] | undefined

          if (!BlockchainServiceHelper.doesBlockchainSupported(blockchain)) return previous

          const service = BlockchainServiceHelper.bsAggregator.blockchainServicesByName[blockchain]

          previous[blockchain] = tokens?.map(token => service.tokenService.normalizeHash(token)) || []

          return previous
        },
        {}
      )

      return {
        ...state,
        data: {
          ...state.data,
          hiddenTokensByBlockchain,
        },
      }
    },
    2: (state: any) => {
      delete state.data.migrationsNeo3

      return state
    },
    3: (state: any) => {
      const hiddenTokensByBlockchain = state.data.hiddenTokensByBlockchain as THiddenTokenByBlockchain

      return {
        ...state,
        data: {
          ...state.data,
          hiddenTokensByBlockchain: {
            ...hiddenTokensByBlockchain,
            neo3: [...(hiddenTokensByBlockchain.neo3 || []), '0xb249c1c038545a9e9d223f54accd85e457e4909e'],
          },
        },
      }
    },
    4: (state: any) => {
      const { neoLegacy: _hiddenTokens, ...hiddenTokensByBlockchain } = state.data.hiddenTokensByBlockchain || {}
      const { neoLegacy: _lastIndexes, ...lastIndexesByWallet } = state.data.lastIndexesByWallet || {}

      return {
        ...state,
        data: {
          ...state.data,
          hiddenTokensByBlockchain,
          lastIndexesByWallet,
        },
      }
    },
  }
}
