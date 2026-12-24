import { ContactsHelper } from '@renderer/helpers/ContactsHelper'

export function getContactMigrations() {
  return {
    0: (state: any) => ({
      ...state,
      data: ContactsHelper.encryptContacts(state.data),
    }),
    1: (state: any) => ({
      ...state,
      data: (state.data || []).reduce((accumulator: any[], contact: any) => {
        const addresses = (contact.addresses || []).filter((address: any) => address.blockchain !== 'neoLegacy')

        if (addresses.length === 0 && contact.addresses?.length > 0) return accumulator

        accumulator.push({ ...contact, addresses })

        return accumulator
      }, []),
    }),
  }
}
