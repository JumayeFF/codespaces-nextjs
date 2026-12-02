
import { useState, useEffect } from 'react'

import '../global.css'
import '../styles/themes.css'
import '../styles/components.css'
import '../styles/home.css'
import '../styles/chat.css'
import '../styles/responsive.css'

import Sidebar from '../components/Sidebar'
import Header from '../components/Header'
import { supabase } from '../lib/supabase'

export default function App({ Component, pageProps }) {
  const [isHovered, setIsHovered] = useState(false)
  const [userId, setUserId] = useState(null)

  // Глобальная тема
  useEffect(() => {
    const applyTheme = (theme) => {
      const validTheme = theme === 'light' ? 'light' : 'dark'

      document.documentElement.setAttribute('data-theme', validTheme)

      try {
        localStorage.setItem('neovoid-theme', validTheme)
      } catch (error) {
        console.error('Theme storage error:', error)
      }
    }

    let savedTheme = 'dark'

    try {
      savedTheme = localStorage.getItem('neovoid-theme') || 'dark'
    } catch (error) {
      console.error('Theme loading error:', error)
    }

    applyTheme(savedTheme)

    const handleThemeChange = (event) => {
      applyTheme(event.detail)
    }

    const handleStorageChange = (event) => {
      if (event.key === 'neovoid-theme') {
        applyTheme(event.newValue || 'dark')
      }
    }

    window.addEventListener('neovoid-theme-change', handleThemeChange)
    window.addEventListener('storage', handleStorageChange)

    return () => {
      window.removeEventListener('neovoid-theme-change', handleThemeChange)
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [])

  // Авторизация
  useEffect(() => {
    let mounted = true

    const getCurrentSession = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (error) {
        console.error('Session error:', error)
        return
      }

      if (mounted) {
        setUserId(data.session?.user?.id || null)
      }
    }

    getCurrentSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setUserId(session?.user?.id || null)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Обновление последнего посещения
  useEffect(() => {
    if (!userId) return

    let updating = false

    const updateLastSeen = async () => {
      if (updating || document.visibilityState !== 'visible') return

      updating = true

      try {
        const { error } = await supabase
          .from('profiles')
          .update({
            last_seen: new Date().toISOString(),
          })
          .eq('id', userId)

        if (error) {
          console.error('Last seen update error:', error)
        }
      } finally {
        updating = false
      }
    }

    updateLastSeen()

    const interval = setInterval(updateLastSeen, 60 * 1000)

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updateLastSeen()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [userId])

  const sidebarWidth = isHovered ? 250 : 80

  return (
    <div className="app-shell" style={{ display: 'flex', width: '100%', minWidth: 0 }}>
      <Sidebar
        isHovered={isHovered}
        setIsHovered={setIsHovered}
      />

      <div
  className="app-main"
  style={{
    marginLeft: `${sidebarWidth}px`,
    width: `calc(100% - ${sidebarWidth}px)`,
    minWidth: 0,
    boxSizing: 'border-box',
    transition: 'margin 0.3s ease, width 0.3s ease',
  }}
>
        <Header isHovered={isHovered} />

        <div style={{ paddingTop: '60px', minWidth: 0 }}>
          <Component {...pageProps} />
        </div>
      </div>
    </div>
  )
}
