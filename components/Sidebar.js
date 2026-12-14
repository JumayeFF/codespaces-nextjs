
import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

const HomeIcon = () => (
  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 10.5L12 3l9 7.5" />
    <path d="M5.5 9.5V20h13V9.5" />
    <path d="M9 20v-6h6v6" />
  </svg>
)

const ChatIcon = () => (
  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="14" rx="4" />
    <path d="M8 18v3l4-3" />
  </svg>
)

const PostsIcon = () => (
  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <rect x="4" y="3" width="16" height="18" rx="3" />
    <path d="M8 8h8" />
    <path d="M8 12h8" />
    <path d="M8 16h5" />
  </svg>
)

const SubscriptionsIcon = () => (
  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l8 9-8 9-8-9 8-9z" />
    <path d="M12 8v8" />
    <path d="M8 12h8" />
  </svg>
)

const StreamIcon = () => (
  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="6" width="18" height="13" rx="3" />
    <path d="M10 10l5 2.5-5 2.5v-5z" />
    <path d="M8 3l-2 3" />
    <path d="M16 3l2 3" />
  </svg>
)

const ProfileIcon = () => (
  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 20c.5-3.5 3.2-5.5 7-5.5s6.5 2 7 5.5" />
  </svg>
)

const AdminIcon = () => (
  <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
)

export default function Sidebar({ isHovered, setIsHovered }) {
  const [profile, setProfile] = useState(null)
  const [wallet, setWallet] = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [currentUserId, setCurrentUserId] = useState(null)
  const [unreadCount, setUnreadCount] = useState(0)
  const [isAdmin, setIsAdmin] = useState(false)

  const router = useRouter()

  // =========================================
  // USER DATA
  // =========================================

  useEffect(() => {
    let isActive = true

    const loadUserData = async (userId) => {
      const [profileResult, walletResult, adminResult] = await Promise.all([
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

        supabase.rpc('is_admin'),
      ])

      if (!isActive) return

      if (profileResult.error) {
        console.error('Profile error:', profileResult.error)
      } else {
        setProfile(profileResult.data)
      }

      if (walletResult.error) {
        console.error('Wallet error:', walletResult.error)
      } else {
        setWallet(walletResult.data)
      }

      if (adminResult.error) {
        console.error('Admin check error:', adminResult.error)
        setIsAdmin(false)
      } else {
        setIsAdmin(adminResult.data === true)
      }
    }

    const checkUser = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (!isActive) return

      if (error) {
        console.error('Session error:', error)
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
        setIsAdmin(false)
      }
    }

    checkUser()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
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
        setIsAdmin(false)
      }
    })

    return () => {
      isActive = false
      subscription.unsubscribe()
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
        console.error('Unread messages error:', error)
        return
      }

      const total = count || 0
      setUnreadCount(total)

      try {
        localStorage.setItem('neovoid-unread-count', String(total))
      } catch (error) {
        console.error(error)
      }
    }

    try {
      const savedCount = localStorage.getItem('neovoid-unread-count')

      if (savedCount !== null) {
        setUnreadCount(Math.max(0, Number(savedCount) || 0))
      }
    } catch (error) {
      console.error(error)
    }

    loadUnreadCount()

    const channel = supabase
      .channel(`sidebar-unread-${currentUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
        },
        loadUnreadCount
      )
      .subscribe()

    const handleUnreadUpdate = (event) => {
      const count = Math.max(0, Number(event.detail?.count) || 0)
      setUnreadCount(count)

      try {
        localStorage.setItem('neovoid-unread-count', String(count))
      } catch (error) {
        console.error(error)
      }
    }

    window.addEventListener('neovoid-unread-count', handleUnreadUpdate)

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
    { href: '/', icon: <HomeIcon />, label: 'Главная' },
    { href: '/chats', icon: <ChatIcon />, label: 'Чаты' },
    { href: '/subscriptions', icon: <SubscriptionsIcon />, label: 'Подписки' },
    { href: '/streams', icon: <StreamIcon />, label: 'Стримы' },
    { href: '/my-posts', icon: <PostsIcon />, label: 'Мои посты' },
    { href: '/profile', icon: <ProfileIcon />, label: 'Профиль' },

    ...(isAdmin
      ? [
          {
            href: '/admin',
            icon: <AdminIcon />,
            label: 'Админ-панель',
          },
        ]
      : []),
  ]

  const isActive = (href) => {
    if (href === '/') return router.pathname === '/'

    return (
      router.pathname === href ||
      router.pathname.startsWith(`${href}/`)
    )
  }

  const renderBadge = () => {
    if (!unreadCount) return null

    return (
      <span className="sidebar-unread-badge">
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
    >
      <div
        className={`sidebar-panel ${isHovered ? 'expanded' : 'collapsed'}`}
      >
        {/* PROFILE */}

        <Link
          href={isAuthenticated ? '/profile' : '/login'}
          className={`sidebar-profile ${isHovered ? 'expanded' : 'collapsed'}`}
        >
          <div
            className={`sidebar-profile-avatar ${
              isHovered ? 'expanded' : 'collapsed'
            }`}
          >
            {isAuthenticated
              ? profile?.display_name?.charAt(0).toUpperCase() || '?'
              : '👤'}
          </div>

          {isHovered && (
            <div className="sidebar-profile-info">
              <p className="sidebar-profile-name">
                {isAuthenticated
                  ? profile?.display_name || 'Профиль'
                  : 'Войти'}
              </p>

              <p className="sidebar-profile-username">
                {profile?.username ? `@${profile.username}` : ''}
              </p>
            </div>
          )}
        </Link>

        {/* NAVIGATION */}

        <nav className="sidebar-navigation">
          {navigation.map((item) => {
            const active = isActive(item.href)

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar-link ${
                  active ? 'active' : ''
                } ${isHovered ? 'expanded' : 'collapsed'}`}
              >
                <span className="sidebar-link-icon">
                  {item.icon}
                  {item.href === '/chats' && renderBadge()}
                </span>

                {isHovered && (
                  <span className="sidebar-link-label">
                    {item.label}
                  </span>
                )}

                {isHovered &&
                  item.href === '/chats' &&
                  unreadCount > 0 && (
                    <span className="sidebar-unread-count">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
              </Link>
            )
          })}
        </nav>

        {/* WALLET */}

        {isAuthenticated && (
          <div className="sidebar-wallet">
            <div className="sidebar-wallet-content">
              {isHovered && (
                <span className="sidebar-wallet-label">
                  Баланс:
                </span>
              )}

              <span className="sidebar-wallet-balance">
                {wallet?.balance ?? 0} {isHovered ? 'TMT' : ''}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* MOBILE NAVIGATION */}

      <nav className="mobile-bottom-nav" aria-label="Основная навигация">
        {navigation.map((item) => {
          const active = isActive(item.href)

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`mobile-nav-link ${active ? 'active' : ''}`}
            >
              <span className="mobile-nav-icon">
                {item.icon}
                {item.href === '/chats' && renderBadge()}
              </span>

              <small>{item.label}</small>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
