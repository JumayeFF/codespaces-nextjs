import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'

export default function Header({ isHovered }) {
  const router = useRouter()
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)

  useEffect(() => {
    const getUser = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      setCurrentUser(user)
    }
    getUser()
  }, [])

  if (router.pathname === '/login' || router.pathname === '/register') return null

  const handleSearch = async (query) => {
    setSearchQuery(query)
    if (query.length < 2) {
      setSearchResults([])
      return
    }

    setIsSearching(true)
    
    let supabaseQuery = supabase
      .from('profiles')
      .select('id, display_name, username, avatar_url')
      .or(`display_name.ilike.%${query}%,username.ilike.%${query}%`)
      .limit(5)

    if (currentUser) {
      supabaseQuery = supabaseQuery.neq('id', currentUser.id)
    }

    const { data, error } = await supabaseQuery

    if (!error && data) {
      setSearchResults(data)
    }
    setIsSearching(false)
  }

  return (
    <header style={{
      position: 'fixed',
      top: 0,
      left: isHovered ? '250px' : '80px',
      right: 0,
      height: '60px',
      background: 'rgba(10, 10, 20, 0.8)',
      backdropFilter: 'blur(10px)',
      borderBottom: '1px solid var(--border-glow)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 30px',
      zIndex: 40,
      transition: 'left 0.3s ease'
    }}>
      
      {/* Логотип (SVG) */}
      <Link href="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '10px' }}>
        
        
        <h1 style={{ 
          margin: 0, 
          fontSize: '22px', 
          fontWeight: '700',
          fontFamily: 'sans-serif',
          color: 'white',
          letterSpacing: '-0.5px'
        }}>
          neovoid
        </h1>
      </Link>

      {/* Строка поиска */}
      <div style={{ position: 'relative', width: '300px', marginLeft: 'auto', marginRight: '20px' }}>
        <input
          type="text"
          placeholder="Поиск людей..."
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          className="pandora-input"
          style={{ padding: '8px 15px', fontSize: '14px', height: '40px', margin: 0 }}
        />
        
        {searchQuery.length >= 2 && (
          <div style={{
            position: 'absolute',
            top: '45px',
            left: 0,
            right: 0,
            background: 'var(--bg-card)',
            border: '1px solid var(--neon-blue)',
            borderRadius: '10px',
            boxShadow: '0 5px 15px rgba(0,0,0,0.5)',
            zIndex: 100,
            maxHeight: '300px',
            overflowY: 'auto',
            backdropFilter: 'blur(10px)'
          }}>
            {isSearching ? (
              <p style={{ padding: '10px', color: 'var(--text-muted)', margin: 0, textAlign: 'center' }}>Поиск...</p>
            ) : searchResults.length === 0 ? (
              <p style={{ padding: '10px', color: 'var(--text-muted)', margin: 0, textAlign: 'center' }}>Никого не найдено</p>
            ) : (
              searchResults.map((user) => (
                <Link key={user.id} href={`/user/${user.username}`} style={{ textDecoration: 'none' }}>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px',
                    borderBottom: '1px solid rgba(255,255,255,0.1)',
                    cursor: 'pointer',
                    transition: 'background 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(0, 240, 255, 0.1)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                  onClick={() => setSearchQuery('')}
                  >
                    <div style={{ width: '35px', height: '35px', borderRadius: '50%', background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '16px', color: 'white' }}>
                      {user.display_name?.charAt(0).toUpperCase() || '?'}
                    </div>
                    <div style={{ overflow: 'hidden' }}>
                      <p style={{ margin: 0, fontWeight: 'bold', color: 'var(--text-main)', fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.display_name}</p>
                      <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>@{user.username}</p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '20px' }}>
        <Link href="/" style={{ color: 'var(--text-muted)', textDecoration: 'none', fontSize: '14px', fontWeight: '600' }}>Главная</Link>
      </div>
    </header>
  )
}