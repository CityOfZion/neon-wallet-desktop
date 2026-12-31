import { Crisp } from 'crisp-sdk-web'

import { SharedEnvHelper } from '@shared/helpers/SharedEnvHelper'

const CHAT_ELEMENT_ID = '#crisp-chatbox'

export class CrispHelper {
  static #inertElements = new Set<HTMLElement>()
  static #opener: HTMLElement | null = null
  static #fallbackOpener: HTMLElement | null = null
  static #isOpened = false

  static #bodyObserver = new MutationObserver(mutations => {
    mutations.forEach(mutation => mutation.addedNodes.forEach(CrispHelper.#makeInert))
  })

  static #makeInert(node: Node) {
    if (
      !(node instanceof HTMLElement) ||
      node.inert ||
      node.matches(CHAT_ELEMENT_ID) ||
      node.querySelector(CHAT_ELEMENT_ID)
    ) {
      return
    }

    node.inert = true

    CrispHelper.#inertElements.add(node)
  }

  static #handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return

    event.preventDefault()
    event.stopPropagation()

    Crisp.chat.close()
  }

  static #handlePointerDown(event: PointerEvent) {
    const chatbox = document.querySelector(CHAT_ELEMENT_ID)

    if (!chatbox || !(event.target instanceof Node) || (event.target !== chatbox && chatbox.contains(event.target))) {
      return
    }

    Crisp.chat.close()
  }

  static #trapFocus() {
    CrispHelper.#isOpened = true

    Array.from(document.body.children).forEach(CrispHelper.#makeInert)

    CrispHelper.#bodyObserver.observe(document.body, { childList: true })

    window.addEventListener('keydown', CrispHelper.#handleKeyDown, true)
    window.addEventListener('pointerdown', CrispHelper.#handlePointerDown, true)

    document.querySelector<HTMLElement>(`${CHAT_ELEMENT_ID} textarea`)?.focus()
  }

  static #releaseFocus() {
    window.removeEventListener('keydown', CrispHelper.#handleKeyDown, true)
    window.removeEventListener('pointerdown', CrispHelper.#handlePointerDown, true)

    CrispHelper.#bodyObserver.disconnect()

    CrispHelper.#inertElements.forEach(element => {
      element.inert = false
    })

    CrispHelper.#inertElements.clear()

    const elementToFocus = [CrispHelper.#opener, CrispHelper.#fallbackOpener].find(element => element?.isConnected)

    elementToFocus?.focus()

    CrispHelper.#opener = null
    CrispHelper.#fallbackOpener = null
    CrispHelper.#isOpened = false
  }

  static #captureOpener() {
    const activeElement = document.activeElement

    if (!(activeElement instanceof HTMLElement) || activeElement === document.body) return

    const popoverId = activeElement.closest('[role="dialog"][id]')?.id

    CrispHelper.#opener = activeElement

    CrispHelper.#fallbackOpener = popoverId
      ? document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(popoverId)}"]`)
      : null
  }

  static get isOpened() {
    return CrispHelper.#isOpened
  }

  static setup() {
    if (!SharedEnvHelper.VITE_CRISP_WEBSITE_ID) return

    Crisp.configure(SharedEnvHelper.VITE_CRISP_WEBSITE_ID)

    Crisp.chat.hide()

    Crisp.chat.onChatOpened(CrispHelper.#trapFocus)

    Crisp.chat.onChatClosed(() => {
      CrispHelper.#releaseFocus()

      Crisp.chat.hide()
    })
  }

  static open() {
    CrispHelper.#captureOpener()

    Crisp.chat.show()
    Crisp.chat.open()
  }
}
