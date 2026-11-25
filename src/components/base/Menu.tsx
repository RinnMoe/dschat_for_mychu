import clsx from 'clsx'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GlassBackdrop } from '../../app/liquidGlass.js'
import { useAnchoredPosition, useDismiss } from './anchored.js'
import styles from './Menu.module.css'

export type MenuOption = {
  key: string
  label: string
  icon: ReactNode
  checked?: boolean
  danger?: boolean
  onSelect: () => void
}

/** 支持点击与键盘操作的浮层菜单。 */
export const Menu = ({
  options,
  children,
}: {
  options: MenuOption[]
  children: (props: { open: boolean; toggle: () => void; menuId: string }) => ReactNode
}) => {
  const menuId = useId()
  const [open, setOpen] = useState(false)
  const startAtEnd = useRef(false)
  const close = () => setOpen(false)
  // 左侧对齐并再左移 5px，让菜单文字与触发元素图标对齐
  const { anchorRef, floatingRef, position } = useAnchoredPosition<HTMLSpanElement, HTMLDivElement>(
    open,
    { align: 'start', alignOffset: -5, offset: 4 }
  )
  useDismiss(open, [anchorRef, floatingRef], close)

  useLayoutEffect(() => {
    if (open) {
      const items = floatingRef.current?.querySelectorAll<HTMLButtonElement>('button')
      if (items?.length) {
        items[startAtEnd.current ? items.length - 1 : 0].focus({ preventScroll: true })
      }
    }
  }, [floatingRef, open])

  const closeAndFocusTrigger = () => {
    close()
    anchorRef.current?.querySelector('button')?.focus({ preventScroll: true })
  }

  const handleMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const { key, currentTarget, target } = event
    if (key === 'Escape' || key === 'Tab') {
      closeAndFocusTrigger()
      if (key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    const items = Array.from(currentTarget.querySelectorAll<HTMLButtonElement>('button'))
    const current = items.findIndex((item) => item === target)
    let next: number
    switch (key) {
      case 'ArrowDown':
        next = (current + 1) % items.length
        break
      case 'ArrowUp':
        next = (current + items.length - 1) % items.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = items.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    items[next]?.focus()
  }

  return (
    <>
      <span
        ref={anchorRef}
        className={styles.anchor}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            startAtEnd.current = event.key === 'ArrowUp'
            setOpen(true)
          }
        }}
      >
        {children({
          open,
          toggle: () => {
            startAtEnd.current = false
            setOpen((value) => !value)
          },
          menuId,
        })}
      </span>
      {open
        ? createPortal(
            <div
              id={menuId}
              ref={floatingRef}
              className={styles.menu}
              style={position ?? undefined}
              role="menu"
              onKeyDown={handleMenuKey}
            >
              <GlassBackdrop radius={12} />
              {options.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  role={option.checked === undefined ? 'menuitem' : 'menuitemradio'}
                  aria-checked={option.checked}
                  tabIndex={-1}
                  className={clsx(styles.option, option.danger && styles.danger)}
                  onClick={() => {
                    closeAndFocusTrigger()
                    option.onSelect()
                  }}
                >
                  <span className={styles.icon} aria-hidden="true">
                    {option.icon}
                  </span>
                  {option.label}
                </button>
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
