
import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'

export default function Header({ isHovered }) {
  const router = useRouter()

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [searchError, setSearchError] = useState('')
  const searchAbortControllerRef = useRef(null)

  const [theme, setTheme] = useState('dark')
  const isLight = theme === 'light'

  // Отслеживание темы
  useEffect(() => {
    const updateTheme = () => {
      const currentTheme =
        document.documentElement.getAttribute('data-theme') || 'dark'

      setTheme(currentTheme)
    }

    updateTheme()

    window.addEventListener('neovoid-theme-change', updateTheme)

    const observer = new MutationObserver(updateTheme)

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })

    return () => {
      window.removeEventListener('neovoid-theme-change', updateTheme)
      observer.disconnect()
    }
  }, [])

  // Получение пользователя
  useEffect(() => {
    let isActive = true

    const getUser = async () => {
      try {
        const { data, error } = await supabase.auth.getUser()

        if (!isActive) return

        if (error) {
          console.error('Ошибка получения пользователя:', error.message)
          return
        }

        setCurrentUser(data?.user || null)
      } catch (error) {
        console.error('Неожиданная ошибка авторизации:', error)
      }
    }

    getUser()

    return () => {
      isActive = false
    }
  }, [])

  // Автоматический поиск
  useEffect(() => {
    const trimmedQuery = searchQuery.trim()

    if (trimmedQuery.length < 2) {
      setSearchResults([])
      setSearchError('')
      setIsSearching(false)

      if (searchAbortControllerRef.current) {
        searchAbortControllerRef.current.abort()
        searchAbortControllerRef.current = null
      }

      return
    }

    const timeoutId = setTimeout(() => {
      handleSearch(trimmedQuery)
    }, 300)

    return () => {
      clearTimeout(timeoutId)
    }
  }, [searchQuery, currentUser])

  const escapeIlikePattern = (value) => {
    return value
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_')
  }

  // Поиск пользователей
  const handleSearch = async (query) => {
    const trimmedQuery = query.trim()

    if (trimmedQuery.length < 2) {
      setSearchResults([])
      setIsSearching(false)
      return
    }

    if (searchAbortControllerRef.current) {
      searchAbortControllerRef.current.abort()
    }

    const abortController = new AbortController()
    searchAbortControllerRef.current = abortController

    setIsSearching(true)
    setSearchError('')

    try {
      const safeQuery = escapeIlikePattern(trimmedQuery)

      let supabaseQuery = supabase
        .from('profiles')
        .select('id, display_name, username, avatar_url')
        .or(
          `display_name.ilike.%${safeQuery}%,username.ilike.%${safeQuery}%`
        )
        .limit(5)

      if (currentUser) {
        supabaseQuery = supabaseQuery.neq('id', currentUser.id)
      }

      const { data, error } = await supabaseQuery

      if (abortController.signal.aborted) return

      if (error) {
        setSearchError('Ошибка поиска: ' + error.message)
        setSearchResults([])
        return
      }

      setSearchResults(data || [])
    } catch (error) {
      if (!abortController.signal.aborted) {
        setSearchError('Неожиданная ошибка поиска')
        setSearchResults([])
      }
    } finally {
      if (!abortController.signal.aborted) {
        setIsSearching(false)
      }
    }
  }

  if (router.pathname === '/login' || router.pathname === '/register') {
    return null
  }

  const logoSrc = isLight
    ? '/Neovoid/03_Orbit/Logo_On_Light.svg'
    : '/Neovoid/03_Orbit/Logo_On_Dark.svg'

  return (
    <header
      className="app-header"
      style={{
        left: isHovered ? '250px' : '80px',
      }}
    >
      <Link href="/" className="header-logo-link">
        <img
          src={logoSrc}
          alt="Neovoid"
          className="header-logo"
        />
      </Link>

      <div className="header-search">
        <input
          type="text"
          placeholder="Поиск людей..."
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          className="pandora-input header-search-input"
        />

        {searchQuery.trim().length >= 2 && (
          <div className="header-search-dropdown">
            {isSearching ? (
              <p className="header-search-message">
                Поиск...
              </p>
            ) : searchError ? (
              <p className="header-search-message header-search-error">
                {searchError}
              </p>
            ) : searchResults.length === 0 ? (
              <p className="header-search-message">
                Никого не найдено
              </p>
            ) : (
              searchResults.map((user) => (
                <Link
                  key={user.id}
                  href={`/user/${encodeURIComponent(user.username)}`}
                  className="header-search-result-link"
                  onClick={() => setSearchQuery('')}
                >
                  <div className="header-search-result">
                    <div className="header-search-avatar">
                      {user.avatar_url ? (
                        <img
                          src={user.avatar_url}
                          alt=""
                          className="header-search-avatar-image"
                        />
                      ) : (
                        user.display_name?.charAt(0).toUpperCase() || '?'
                      )}
                    </div>

                    <div className="header-search-user-info">
                      <p className="header-search-user-name">
                        {user.display_name}
                      </p>

                      <p className="header-search-username">
                        @{user.username}
                      </p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        )}
      </div>
    </header>
  )
}
