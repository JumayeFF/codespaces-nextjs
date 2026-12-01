import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'

export default function Sidebar({ isHovered, setIsHovered }) {
  const [profile, setProfile] = useState(null)
  const [wallet, setWallet] = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        setIsAuthenticated(true)
        const { data: profileData } = await supabase.from('profiles').select('*').eq('id', session.user.id).single()
        const { data: walletData } = await supabase.from('wallets').select('*').eq('user_id', session.user.id).single()
        setProfile(profileData)
        setWallet(walletData)
      } else {
        setIsAuthenticated(false)
      }
    }
    checkUser()
  }, [router.pathname])

  if (router.pathname === '/login' || router.pathname === '/register') return null

  const textStyle = {
    opacity: isHovered ? 1 : 0,
    width: isHovered ? 'auto' : 0,
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    transition: 'opacity 0.3s ease, width 0.3s ease',
    display: 'inline-block'
  }

  return (
    <div 
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{ position: 'fixed', left: 0, top: 0, bottom: 0, zIndex: 50, display: 'flex' }}
    >
      <div style={{ 
        width: isHovered ? '250px' : '80px', 
        background: 'var(--bg-card)', 
        backdropFilter: 'blur(10px)', 
        borderRight: '1px solid var(--border-glow)',
        display: 'flex',
        flexDirection: 'column',
        padding: '20px 10px',
        transition: 'width 0.3s ease, padding 0.3s ease',
        overflow: 'hidden'
      }}>
        
        {/* Шапка: Профиль или Вход */}
        {isAuthenticated ? (
          <Link href="/profile" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '30px', padding: '10px', borderRadius: '12px', background: 'rgba(255,255,255,0.05)' }}>
            <div style={{ width: '45px', height: '45px', borderRadius: '50%', background: 'linear-gradient(45deg, var(--neon-blue), var(--neon-purple))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', color: 'white', flexShrink: 0 }}>
              {profile?.display_name?.charAt(0).toUpperCase() || '?'}
            </div>
            <div style={textStyle}>
              <p style={{ margin: 0, fontWeight: 'bold', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{profile?.display_name}</p>
              <p style={{ margin: 0, fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>@{profile?.username}</p>
            </div>
          </Link>
        ) : (
          <Link href="/login" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '30px', padding: '10px', borderRadius: '12px', background: 'rgba(0, 240, 255, 0.1)', border: '1px solid var(--neon-blue)' }}>
            <div style={{ width: '45px', height: '45px', borderRadius: '50%', background: 'var(--neon-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px', color: 'white', flexShrink: 0 }}>
              👤
            </div>
            <div style={textStyle}>
              <p style={{ margin: 0, fontWeight: 'bold', color: 'var(--neon-blue)' }}>Войти</p>
            </div>
          </Link>
        )}

        {/* Навигация */}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '10px', flexGrow: 1 }}>
          <Link href="/" className={`sidebar-link ${router.pathname === '/' ? 'active' : ''}`} style={{ justifyContent: isHovered ? 'flex-start' : 'center', padding: '12px 0' }}>
            <span style={{ fontSize: '20px', marginRight: isHovered ? '10px' : '0', transition: 'margin 0.3s' }}>🌍</span>
            <span style={textStyle}>Лента</span>
          </Link>
          
          {isAuthenticated && (
            <>
              <Link href="/chats" className="sidebar-link" style={{ justifyContent: isHovered ? 'flex-start' : 'center', padding: '12px 0' }}>
                <span style={{ fontSize: '20px', marginRight: isHovered ? '10px' : '0', transition: 'margin 0.3s' }}>💬</span>
                <span style={textStyle}>Чаты</span>
              </Link>
              <Link href="/settings" className="sidebar-link" style={{ justifyContent: isHovered ? 'flex-start' : 'center', padding: '12px 0' }}>
                <span style={{ fontSize: '20px', marginRight: isHovered ? '10px' : '0', transition: 'margin 0.3s' }}>⚙️</span>
                <span style={textStyle}>Настройки</span>
              </Link>
            </>
          )}
        </nav>

        {/* Подвал: Баланс */}
        {isAuthenticated && (
          <div style={{ borderTop: '1px solid var(--border-glow)', paddingTop: '20px' }}>
            <div style={{ display: 'flex', justifyContent: isHovered ? 'space-between' : 'center', fontSize: '14px', whiteSpace: 'nowrap' }}>
              {isHovered && <span style={textStyle}>Баланс:</span>}
              <span style={{ color: 'var(--neon-blue)', fontWeight: 'bold' }}>{wallet?.balance || 0} {isHovered ? 'TMT' : ''}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}