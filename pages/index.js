import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'

export default function Home() {
  const router = useRouter()
  const [error, setError] = useState(null)

  useEffect(() => {
    let isActive = true

    const checkUser = async () => {
      try {
        const { data, error } = await supabase.auth.getSession()

        if (!isActive) return

        if (error) {
          setError(error.message)
          return
        }

        if (data.session) {
          router.replace('/profile')
        } else {
          router.replace('/login')
        }
      } catch (err) {
        if (isActive) setError(err.message ?? 'Не удалось проверить сессию')
      }
    }

    checkUser()

    return () => {
      isActive = false
    }
  }, [router])

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-deep)',
      }}
    >
      <h1
        style={{
          color: 'var(--neon-blue)',
          fontSize: '24px',
          fontFamily: 'Montserrat, sans-serif',
        }}
      >
        {error ? `Ошибка: ${error}` : 'Загрузка Пандоры...'}
      </h1>
    </div>
  )
}