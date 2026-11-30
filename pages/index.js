import { useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useRouter } from 'next/router'

export default function Home() {
  const router = useRouter()

  useEffect(() => {
    const checkUser = async () => {
      // Проверяем, залогинен ли пользователь
      const { data: { session } } = await supabase.auth.getSession()

      if (session) {
        // Если да — отправляем в профиль
        router.push('/profile')
      } else {
        // Если нет — на страницу входа
        router.push('/login')
      }
    }
    checkUser()
  }, [router])

  // Пока идет проверка, показываем неоновый экран загрузки
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-deep)' }}>
      <h1 style={{ color: 'var(--neon-blue)', fontSize: '24px', fontFamily: 'Montserrat, sans-serif' }}>
        Загрузка Пандоры...
      </h1>
    </div>
  )
}
