import { create } from 'zustand'

/** 会话搜索面板由侧边栏触发，挂载在 App 根部，避免侧边栏关闭时一起卸载。 */
export const useConversationSearch = create<{ open: boolean }>(() => ({ open: false }))

export const openConversationSearch = () => useConversationSearch.setState({ open: true })
export const closeConversationSearch = () => useConversationSearch.setState({ open: false })
