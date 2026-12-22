import { ChangeEvent } from 'react'

import { useTranslation } from 'react-i18next'

import { Banner } from '@renderer/components/Banner'
import { BlockchainIcon } from '@renderer/components/BlockchainIcon'
import { Button } from '@renderer/components/Button'
import { IconButton } from '@renderer/components/IconButton'
import { Input } from '@renderer/components/Input'
import { Separator } from '@renderer/components/Separator'
import { Tooltip } from '@renderer/components/Tooltip'

import { StringHelper } from '@renderer/helpers/StringHelper'
import { TestHelper } from '@renderer/helpers/TestHelper'
import { UtilsHelper } from '@renderer/helpers/UtilsHelper'

import { useActions } from '@renderer/hooks/useActions'
import { useModalNavigate, useModalState } from '@renderer/hooks/useModalRouter'
import { useAppDispatch } from '@renderer/hooks/useRedux'

import { SideModalLayout } from '@renderer/layouts/SideModal'

import MdDeleteForever from '@renderer/assets/images/md-delete-forever.svg?react'
import TbPencil from '@renderer/assets/images/tb-pencil.svg?react'
import TbPlus from '@renderer/assets/images/tb-plus.svg?react'

import { contactReducerActions } from '@renderer/store/reducers/contact'
import type { TModalState } from '@shared/types/modal'
import { TContact, TContactAddress } from '@shared/types/store'

const MAX_NAME_LENGTH = 30

type TFormData = {
  name: string
  addresses: TContactAddress[]
}

const PersistContactModal = () => {
  const { t } = useTranslation('modals', { keyPrefix: 'persistContact' })
  const { t: tCommon } = useTranslation('common', { keyPrefix: 'general' })
  const { modalNavigate, modalNavigateWrapper } = useModalNavigate()
  const modalState = useModalState<TModalState<'persist-contact'>>()
  const dispatch = useAppDispatch()

  const modalStateContact = modalState?.contact
  const modalStateAddresses = modalState?.addresses

  const { actionData, actionState, handleAct, setData, setError } = useActions<TFormData>({
    name: modalStateContact?.name || '',
    addresses: modalStateAddresses || modalStateContact?.addresses || [],
  })

  const handleAddAddress = (address: TContactAddress, index?: number) =>
    setData(({ addresses }) => ({
      addresses:
        typeof index === 'number'
          ? addresses.map((currentAddress, currentIndex) => (currentIndex === index ? address : currentAddress))
          : [...addresses, address],
    }))

  const handleDeleteAddress = (addressToDeleteIndex: number) => {
    setData(prev => ({ addresses: prev.addresses.filter((_, index) => index !== addressToDeleteIndex) }))

    if (actionData.addresses.length - 1 == 0) {
      setError('addresses', t('emptyAddresses'))
    }
  }

  const openAddAddressModal = (address?: TContactAddress, index?: number) =>
    modalNavigate('add-address', {
      state: {
        contactName: actionData.name,
        address,
        index,
        handleAddAddress,
      },
    })

  const handleDeleteContact = (contact: TContact) => {
    dispatch(contactReducerActions.deleteContact(contact.id))
    modalNavigate(-1)
  }

  const handleChangeName = (event: ChangeEvent<HTMLInputElement>) => {
    const name = event.target.value
    setData({ name })
  }

  const handleSubmit = async (data: TFormData) => {
    const nameValidation = StringHelper.validateValue(data.name, MAX_NAME_LENGTH)
    const nameTrimmed = nameValidation.trimmedValue

    if (nameValidation.isEmpty) {
      setError('name', t('invalidName'))
      return
    }

    if (nameValidation.isTooLong) {
      setError('name', t('nameIsTooLong', { length: MAX_NAME_LENGTH }))
      return
    }

    if (modalStateContact) {
      dispatch(
        contactReducerActions.saveContact({ name: nameTrimmed, addresses: data.addresses, id: modalStateContact.id })
      )
    } else {
      const newContact: TContact = { name: nameTrimmed, addresses: data.addresses, id: UtilsHelper.uuid() }
      dispatch(contactReducerActions.saveContact(newContact))
    }

    modalNavigate(-1)
  }

  return (
    <SideModalLayout
      heading={modalStateContact ? t('editContact') : t('addContact')}
      headingIcon={modalStateContact ? <TbPencil aria-hidden /> : <TbPlus aria-hidden />}
    >
      <form onSubmit={handleAct(handleSubmit)} className="flex h-full min-h-0 flex-col justify-between">
        <div className="flex min-h-0 flex-col gap-y-6">
          <div>
            <label htmlFor="input-contact-name" className="block pb-2 font-bold text-gray-100 uppercase">
              {t('name')}
            </label>
            <Input
              id="input-contact-name"
              testId="input-contact-name"
              placeholder={t('enterAName')}
              value={actionData.name}
              onChange={handleChangeName}
              errorMessage={actionState.errors.name}
              maxLength={MAX_NAME_LENGTH}
              compacted
              clearable
            />
          </div>

          <div className="flex min-h-0 flex-col">
            <div className="pb-2 font-bold text-gray-100 uppercase">{t('addresses')}</div>

            <div className="min-h-0 overflow-y-auto">
              {actionData.addresses.map((contactAddress, index) => (
                <div
                  key={`address-${contactAddress.address}-${index}`}
                  className="bg-asphalt mb-4 flex h-8.5 w-full items-center justify-between rounded-sm pr-3 pl-4"
                >
                  <div className="flex min-w-0 grow items-center gap-x-1">
                    <BlockchainIcon
                      blockchain={contactAddress.blockchain}
                      className="min-size-3 max-size-3 size-3 text-white"
                    />

                    <span {...TestHelper.buildTestObject('contact-address-text')} className="truncate">
                      {contactAddress.address}
                    </span>
                  </div>
                  <Tooltip title={tCommon('edit')}>
                    <IconButton
                      aria-label={tCommon('edit')}
                      icon={<TbPencil aria-hidden className="text-blue size-5" />}
                      compacted
                      type="button"
                      onClick={() => openAddAddressModal(contactAddress, index)}
                      className="items-center"
                      {...TestHelper.buildTestObject('edit-contact-address-button')}
                    />
                  </Tooltip>

                  <Tooltip title={tCommon('remove')}>
                    <IconButton
                      aria-label={tCommon('remove')}
                      icon={<MdDeleteForever aria-hidden className="text-pink size-5" />}
                      compacted
                      type="button"
                      onClick={modalNavigateWrapper('delete-contact', {
                        state: {
                          firstName: contactAddress.address,
                          secondName: modalStateContact?.name,
                          onButtonClick: () => handleDeleteAddress(index),
                          modalTitle: t('deleteAddress.title'),
                          warningText: t('deleteAddress.warningText'),
                          warningDescription: t('deleteAddress.warningDescription'),
                          buttonLabel: t('deleteAddress.buttonDeleteLabel'),
                          truncateFirstName: true,
                        },
                      })}
                      className="items-center"
                      {...TestHelper.buildTestObject('delete-contact-address-button')}
                    />
                  </Tooltip>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-y-6">
              {actionData.addresses.length <= 0 && (
                <Banner
                  type="error"
                  message={t('noAddressesFound')}
                  className="mt-4"
                  {...TestHelper.buildTestObject('not-found-contact-address')}
                />
              )}

              {actionState.errors.addresses && (
                <div {...TestHelper.buildTestObject('error-message-contact-address')} className="text-pink py-1">
                  {actionState.errors.addresses}
                </div>
              )}

              <Separator />

              <div className="flex justify-center">
                <Button
                  type="button"
                  leftIcon={<TbPlus aria-hidden />}
                  label={t('addAddress')}
                  variant="outlined"
                  disabled={!actionData.name}
                  onClick={() => openAddAddressModal()}
                  className="w-full"
                  flat
                  iconsOnEdge={false}
                  {...TestHelper.buildTestObject('add-more-contact-button')}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-y-4">
          {modalStateContact && (
            <div className="flex flex-col gap-y-4 pt-4">
              <Separator />
              <Button
                label={t('deleteContact.title')}
                type="button"
                leftIcon={<MdDeleteForever aria-hidden />}
                variant="outlined"
                onClick={modalNavigateWrapper('delete-contact', {
                  state: {
                    firstName: modalStateContact.name,
                    onButtonClick: () => handleDeleteContact(modalStateContact),
                    modalTitle: t('deleteContact.title'),
                    warningText: t('deleteContact.warningText'),
                    warningDescription: t('deleteContact.warningDescription'),
                    buttonLabel: t('deleteContact.buttonDeleteLabel'),
                  },
                })}
                colorSchema="error"
                flat
                iconsOnEdge={false}
                {...TestHelper.buildTestObject('delete-contact-button')}
              />
            </div>
          )}

          <Button
            label={modalStateContact ? tCommon('save') : t('saveContact')}
            flat
            disabled={actionData.addresses.length <= 0 || !actionState.isValid || actionState.isActing}
            type="submit"
            iconsOnEdge={false}
            {...TestHelper.buildTestObject('save-contact-button')}
          />
        </div>
      </form>
    </SideModalLayout>
  )
}

export default PersistContactModal
