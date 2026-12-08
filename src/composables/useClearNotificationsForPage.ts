import { onMounted, watch } from 'vue'
import { useNotificationStore } from '../stores/notifications'

/**
 * A l'ouverture d'un ecran, marque comme lues les notifications qui y menent
 * (meme `href`), et aussi celles qui arrivent pendant qu'on y est : le badge du
 * menu et la cloche se vident tout de suite.
 */
export function useClearNotificationsForPage(href: string) {
  const store = useNotificationStore()
  const clear = () => {
    for (const n of store.notifications) {
      if (!n.read && n.href === href) void store.markAsRead(n.id)
    }
  }
  onMounted(async () => {
    await store.ensureLoaded().catch(() => {})
    clear()
  })
  watch(() => store.notifications.length, clear)
}
