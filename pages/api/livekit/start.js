
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'crypto'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const authHeader = req.headers.authorization

    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authorization required' })
    }

    const accessToken = authHeader.slice(7)

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return res.status(500).json({
        error: 'Supabase is not configured',
      })
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(accessToken)

    if (authError || !user) {
      return res.status(401).json({ error: 'Invalid session' })
    }

    const { title } = req.body || {}

    if (
      typeof title !== 'string' ||
      title.trim().length < 3 ||
      title.trim().length > 100
    ) {
      return res.status(400).json({
        error: 'Название должно содержать от 3 до 100 символов',
      })
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })

    const roomName = `golda_${randomUUID().replace(/-/g, '')}`

    const { data: stream, error: insertError } = await adminClient
      .from('live_streams')
      .insert({
        host_id: user.id,
        title: title.trim(),
        room_name: roomName,
        status: 'starting',
        access_type: 'public',
      })
      .select('id, title, room_name, status, started_at')
      .single()

    if (insertError) {
      console.error('STREAM INSERT ERROR:', {
        code: insertError.code,
        message: insertError.message,
        details: insertError.details,
        hint: insertError.hint,
      })

      if (insertError.code === '23505') {
        return res.status(409).json({
          error: 'У вас уже есть активная или запускающаяся трансляция',
        })
      }

      return res.status(500).json({
        error: insertError.message,
        code: insertError.code,
        details: insertError.details,
        hint: insertError.hint,
      })
    }

    return res.status(201).json({
      success: true,
      stream,
    })
  } catch (error) {
    console.error('LiveKit start error:', error)

    return res.status(500).json({
      error: error.message || 'Internal server error',
    })
  }
}
