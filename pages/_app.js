
import { useState, useEffect } from 'react'
import '../global.css'
import Sidebar from '../components/Sidebar'
import Header from '../components/Header'
import { supabase } from '../lib/supabase'

export default function App({ Component, pageProps }) {
  const [isHovered, setIsHovered] = useState(false)
  const [userId, setUserId] = useState(null)

  // Отслеживание авторизации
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
      setUserId(session?.user?.id || null)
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
      if (
        updating ||
        document.visibilityState !== 'visible'
      ) {
        return
      }

      updating = true

      const { error } = await supabase
        .from('profiles')
        .update({
          last_seen: new Date().toISOString(),
        })
        .eq('id', userId)

      if (error) {
        console.error('Last seen update error:', error)
      }

      updating = false
    }

    // Первое обновление
    updateLastSeen()

    // Повторное обновление каждые 60 секунд
    const interval = setInterval(() => {
      updateLastSeen()
    }, 60 * 1000)

    // Обновление при возвращении на вкладку
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        updateLastSeen()
      }
    }

    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange
    )

    return () => {
      clearInterval(interval)

      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange
      )
    }
  }, [userId])

  return (
    <div className="app-shell" style={{ display: 'flex' }}>
      <Sidebar
        isHovered={isHovered}
        setIsHovered={setIsHovered}
      />

      <div
        className="app-main"
        style={{
          marginLeft: isHovered ? '250px' : '80px',
          width: '100%',
          transition: 'margin 0.3s ease',
        }}
      >
        <Header isHovered={isHovered} />

        <div style={{ paddingTop: '60px' }}>
          <Component {...pageProps} />
        </div>
      </div>
    </div>
  )
}
