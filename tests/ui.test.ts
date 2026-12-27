import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as React from 'react'
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CharacterCreator } from '../src/components/CharacterCreator'
import { GameScreen } from '../src/components/GameScreen'
import { Home } from '../src/components/Home'
import { createGame, nextStage } from '../src/game/engine'
import { defaultMeta } from '../src/game/storage'
import type { CharacterDraft, GameState, PanelId, WorldId } from '../src/game/types'

;(globalThis as typeof globalThis & { React: typeof React }).React = React

type InteractiveProps = {
  children?: ReactNode
  disabled?: boolean
  onChange?: (...args: never[]) => unknown
  onClick?: (...args: never[]) => unknown
}

const character: CharacterDraft = {
  name: '测试角色',
  gender: '无定',
  origin: '普通家庭',
  talent: '天生乐观',
  difficulty: '普通',
}

const textContent = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textContent).join('')
  if (!isValidElement(node)) return ''
  const element = node as ReactElement<{ children?: ReactNode }>
  return textContent(element.props.children)
}

const findInteractive = (root: ReactNode, text: string): ReactElement<InteractiveProps> => {
  let match: ReactElement<InteractiveProps> | undefined

  const visit = (node: ReactNode) => {
    if (match) return
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    if (!isValidElement(node)) return

    const element = node as ReactElement<InteractiveProps>
    if ((element.props.onClick || element.props.onChange) && textContent(element).includes(text)) {
      match = element
      return
    }

    visit(element.props.children)
  }

  visit(root)
  if (!match) throw new Error(`未找到交互控件：${text}`)
  return match
}

const createHome = (overrides: Partial<Parameters<typeof Home>[0]> = {}) => {
  const props: Parameters<typeof Home>[0] = {
    meta: { ...defaultMeta, settings: { ...defaultMeta.settings } },
    hasSave: false,
    onStart: () => undefined,
    onContinue: () => undefined,
    onOpenLibrary: () => undefined,
    onOpenAchievements: () => undefined,
    onOpenSettings: () => undefined,
    onReset: () => undefined,
    onLogoClick: () => undefined,
    onToggleAutoSave: () => undefined,
    dialog: null,
    onCloseDialog: () => undefined,
    logoClicks: 0,
    ...overrides,
  }
  return Home(props)
}

const createGameScreen = (
  game: GameState,
  overrides: Partial<{
    activePanel: PanelId
    onPanel: (panel: PanelId) => void
    onNext: () => void
    onChoose: (index: number) => void
    onAction: (action: Parameters<NonNullable<Parameters<typeof GameScreen>[0]['onAction']>>[0]) => void
    onSave: () => void
    onLoad: () => void
    onRestart: () => void
    onHome: () => void
    onToggleAutoSave: () => void
  }> = {},
) => {
  const props: Parameters<typeof GameScreen>[0] = {
    game,
    meta: { ...defaultMeta, settings: { ...defaultMeta.settings } },
    activePanel: '属性',
    onPanel: () => undefined,
    onNext: () => undefined,
    onChoose: () => undefined,
    onAction: () => undefined,
    onSave: () => undefined,
    onLoad: () => undefined,
    onRestart: () => undefined,
    onHome: () => undefined,
    onToggleAutoSave: () => undefined,
    ...overrides,
  }
  return GameScreen(props)
}

test('主页渲染、主按钮和禁用的继续按钮可回归', () => {
  const startedWorlds: WorldId[] = []
  let settingsOpened = false
  const home = createHome({
    onStart: (worldId) => startedWorlds.push(worldId),
    onOpenSettings: () => {
      settingsOpened = true
    },
  })

  assert.match(renderToStaticMarkup(home), /文字人生模拟器/)
  assert.equal(findInteractive(home, '继续游戏').props.disabled, true)
  findInteractive(home, '开始新人生').props.onClick?.()
  findInteractive(home, '设置').props.onClick?.()

  assert.deepEqual(startedWorlds, ['modern'])
  assert.equal(settingsOpened, true)
})

test('游戏页面的阶段推进、事件选择和面板切换可回归', () => {
  const game = createGame('modern', character, false)
  let nextClicked = false
  let chosenIndex = -1
  const panels: PanelId[] = []
  const initial = createGameScreen(game, {
    onNext: () => {
      nextClicked = true
    },
    onPanel: (panel) => panels.push(panel),
  })

  assert.match(renderToStaticMarkup(initial), /命运暂时安静/)
  findInteractive(initial, '下一年/下一阶段').props.onClick?.()
  findInteractive(initial, '设置').props.onClick?.()
  assert.equal(nextClicked, true)
  assert.deepEqual(panels, ['设置'])

  const pending = nextStage(game)
  const eventPage = createGameScreen(pending, {
    onChoose: (index) => {
      chosenIndex = index
    },
  })
  const firstOption = pending.pendingEvent?.options[0]
  assert.ok(firstOption)
  findInteractive(eventPage, firstOption.text).props.onClick?.()
  assert.equal(chosenIndex, 0)
})

test('角色创建页面可以完成静态渲染并保留创建入口', () => {
  const markup = renderToStaticMarkup(
    createElement(CharacterCreator, {
      worldId: 'modern',
      cheatNext: false,
      onCreate: () => undefined,
      onBack: () => undefined,
    }),
  )

  assert.match(markup, /角色创建/)
  assert.match(markup, /开始此生/)
})
