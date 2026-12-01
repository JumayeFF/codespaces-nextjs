
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function Sidebar({ isHovered, setIsHovered }) {
  const [profile, setProfile] = useState(null)
  const [wallet, setWallet] = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [currentUserId, setCurrentUserId] = useState(null)
  const [unreadCount, setUnreadCount] = useState(0)

  const router = useRouter()

  // =========================================
  // USER DATA
  // =========================================

  useEffect(() => {
    let isActive = true

    const loadUserData = async (userId) => {
      const [profileResult, walletResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle(),

        supabase
          .from('wallets')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle(),
      ])

      if (!isActive) return

      if (profileResult.error) {
        console.error('Ошибка загрузки профиля:', profileResult.error)
      } else {
        setProfile(profileResult.data)
      }

      if (walletResult.error) {
        console.error('Ошибка загрузки кошелька:', walletResult.error)
      } else {
        setWallet(walletResult.data)
      }
    }

    const checkUser = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (!isActive) return

      if (error) {
        console.error('Ошибка проверки сессии:', error)
        setIsAuthenticated(false)
        setCurrentUserId(null)
        return
      }

      if (data.session) {
        const userId = data.session.user.id

        setIsAuthenticated(true)
        setCurrentUserId(userId)

        await loadUserData(userId)
      } else {
        setIsAuthenticated(false)
        setCurrentUserId(null)
        setProfile(null)
        setWallet(null)
        setUnreadCount(0)
      }
    }

    checkUser()

    const { data: authListener } =
      supabase.auth.onAuthStateChange(async (event, session) => {
        if (!isActive) return

        if (session) {
          setIsAuthenticated(true)
          setCurrentUserId(session.user.id)

          await loadUserData(session.user.id)
        } else {
          setIsAuthenticated(false)
          setCurrentUserId(null)
          setProfile(null)
          setWallet(null)
          setUnreadCount(0)
        }
      })

    return () => {
      isActive = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  // =========================================
  // UNREAD MESSAGES
  // =========================================

  useEffect(() => {
    if (!currentUserId) {
      setUnreadCount(0)
      return
    }

    let isActive = true

    const loadUnreadCount = async () => {
      const { count, error } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('is_read', false)
        .neq('sender_id', currentUserId)

      if (!isActive) return

      if (error) {
        console.error(
          'Ошибка загрузки непрочитанных сообщений:',
          error
        )
        return
      }

      const total = count || 0

      setUnreadCount(total)

      try {
        localStorage.setItem(
          'neovoid-unread-count',
          String(total)
        )
      } catch (error) {
        console.error('Ошибка сохранения счетчика:', error)
      }
    }

    // Сначала показываем сохраненное значение
    try {
      const savedCount = localStorage.getItem(
        'neovoid-unread-count'
      )

      if (savedCount !== null) {
        setUnreadCount(Math.max(0, Number(savedCount) || 0))
      }
    } catch (error) {
      console.error('Ошибка чтения счетчика:', error)
    }

    // Загружаем актуальное количество
    loadUnreadCount()

    // Слушаем изменения сообщений в Supabase
    const channel = supabase
      .channel(`sidebar-unread-${currentUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
        },
        () => {
          loadUnreadCount()
        }
      )
      .subscribe()

    // Слушаем события из chats.js
    const handleUnreadUpdate = (event) => {
      const count = Math.max(
        0,
        Number(event.detail?.count) || 0
      )

      setUnreadCount(count)

      try {
        localStorage.setItem(
          'neovoid-unread-count',
          String(count)
        )
      } catch (error) {
        console.error('Ошибка сохранения счетчика:', error)
      }
    }

    window.addEventListener(
      'neovoid-unread-count',
      handleUnreadUpdate
    )

    return () => {
      isActive = false

      window.removeEventListener(
        'neovoid-unread-count',
        handleUnreadUpdate
      )

      supabase.removeChannel(channel)
    }
  }, [currentUserId])

  // =========================================
  // ROUTING
  // =========================================

  if (
    router.pathname === '/login' ||
    router.pathname === '/register'
  ) {
    return null
  }

  const navigation = [
    { href: '/', icon: '⌂', label: 'Главная' },
    { href: '/subscriptions', icon: '◈', label: 'Подписки' },
    { href: '/chats', icon: '▤', label: 'Чаты' },
    { href: '/profile', icon: '◉', label: 'Профиль' },
  ]

  const isActive = (href) => {
    if (href === '/') return router.pathname === '/'

    return (
      router.pathname === href ||
      router.pathname.startsWith(`${href}/`)
    )
  }

  const textStyle = {
    opacity: isHovered ? 1 : 0,
    width: isHovered ? 'auto' : 0,
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    transition: 'opacity 0.3s ease, width 0.3s ease',
    display: 'inline-block',
  }

  const badgeStyle = {
    position: 'absolute',
    top: '-5px',
    right: '-7px',
    minWidth: '17px',
    height: '17px',
    padding: '0 4px',
    borderRadius: '20px',
    background: 'linear-gradient(135deg, #7775ff, #b36bff)',
    color: '#fff',
    fontSize: '10px',
    fontWeight: 800,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    lineHeight: 1,
    border: '2px solid rgba(15, 15, 30, 0.95)',
    boxShadow: '0 2px 10px rgba(140, 100, 255, 0.35)',
    pointerEvents: 'none',
    zIndex: 5,
  }

  const renderBadge = () => {
    if (!unreadCount) return null

    return (
      <span style={badgeStyle}>
        {unreadCount > 99 ? '99+' : unreadCount}
      </span>
    )
  }

  // =========================================
  // RENDER
  // =========================================

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="app-sidebar"
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        bottom: 0,
        zIndex: 50,
        display: 'flex',
      }}
    >
      {/* DESKTOP SIDEBAR */}
      <div
        style={{
          width: isHovered ? '250px' : '80px',
          background: 'var(--bg-card)',
          backdropFilter: 'blur(10px)',
          borderRight: '1px solid var(--border-glow)',
          display: 'flex',
          flexDirection: 'column',
          padding: '20px 10px',
          transition: 'width 0.3s ease',
          overflow: 'hidden',
        }}
      >
        {/* PROFILE */}
        <Link
          href={isAuthenticated ? '/profile' : '/login'}
          style={{
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            marginBottom: '30px',
            padding: '10px',
            borderRadius: '12px',
            background: 'rgba(255,255,255,0.05)',
          }}
        >
          <div
            style={{
              width: '45px',
              height: '45px',
              borderRadius: '50%',
              background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '20px',
              color: 'white',
              flexShrink: 0,
            }}
          >
            {isAuthenticated
              ? profile?.display_name?.charAt(0).toUpperCase() || '?'
              : '👤'}
          </div>

          <div style={textStyle}>
            <p
              style={{
                margin: 0,
                fontWeight: 'bold',
                color: 'var(--text-main)',
              }}
            >
              {isAuthenticated
                ? profile?.display_name || 'Профиль'
                : 'Войти'}
            </p>

            <p
              style={{
                margin: 0,
                fontSize: '12px',
                color: 'var(--text-muted)',
              }}
            >
              {profile?.username ? `@${profile.username}` : ''}
            </p>
          </div>
        </Link>

        {/* NAVIGATION */}
        <nav
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            flexGrow: 1,
          }}
        >
          {navigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`sidebar-link ${isActive(item.href) ? 'active' : ''}`}
              style={{
                justifyContent: isHovered ? 'flex-start' : 'center',
                padding: '12px 0',
              }}
            >
              <span
                style={{
                  position: 'relative',
                  fontSize: '22px',
                  marginRight: isHovered ? '10px' : 0,
                  minWidth: '25px',
                  textAlign: 'center',
                }}
              >
                {item.icon}

                {item.href === '/chats' && renderBadge()}
              </span>

              <span style={textStyle}>
                {item.label}
              </span>

              {isHovered && item.href === '/chats' && unreadCount > 0 && (
                <span
                  style={{
                    marginLeft: 'auto',
                    minWidth: '20px',
                    padding: '3px 6px',
                    borderRadius: '20px',
                    background: 'rgba(150, 110, 255, 0.2)',
                    color: '#c4a5ff',
                    fontSize: '11px',
                    fontWeight: 800,
                    textAlign: 'center',
                  }}
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Link>
          ))}
        </nav>

        {/* WALLET */}
        {isAuthenticated && (
          <div
            style={{
              borderTop: '1px solid var(--border-glow)',
              paddingTop: '20px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: isHovered ? 'space-between' : 'center',
                fontSize: '14px',
                whiteSpace: 'nowrap',
              }}
            >
              {isHovered && (
                <span style={{ color: 'var(--text-muted)' }}>
                  Баланс:
                </span>
              )}

              <span
                style={{
                  color: 'var(--neon-blue)',
                  fontWeight: 'bold',
                }}
              >
                {wallet?.balance ?? 0} {isHovered ? 'TMT' : ''}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* MOBILE BOTTOM NAVIGATION */}
      <nav
        className="mobile-bottom-nav"
        aria-label="Основная навигация"
      >
        {navigation.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`mobile-nav-link ${isActive(item.href) ? 'active' : ''}`}
          >
            <span style={{ position: 'relative' }}>
              {item.icon}

              {item.href === '/chats' && renderBadge()}
            </span>

            <small>{item.label}</small>
          </Link>
        ))}
      </nav>
    </div>
  )
}
