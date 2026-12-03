
import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'

const MAX_FILE_SIZE = 100 * 1024 * 1024
const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/webm',
]

const EMPTY_FORM = {
  content: '',
  visibility: 'public',
  access_type: 'free',
  tier_ids: [],
  comments_visibility: 'public',
  likes_visibility: 'public',
}

function formatDate(value) {
  if (!value) return ''

  return new Date(value).toLocaleString('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getFileName(file) {
  const cleanName = file.name
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(-100)

  return `${crypto.randomUUID()}-${cleanName}`
}

export default function MyPosts() {
  const [user, setUser] = useState(null)
  const [posts, setPosts] = useState([])
  const [tiers, setTiers] = useState([])

  const [form, setForm] = useState(EMPTY_FORM)
  const [selectedFile, setSelectedFile] = useState(null)
  const [editingPost, setEditingPost] = useState(null)
  const [removeCurrentMedia, setRemoveCurrentMedia] = useState(false)

  const [creatorVerified, setCreatorVerified] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const loadData = useCallback(async (userId) => {
    setLoading(true)
    setError('')

    try {
      const [
        postsResult,
        tiersResult,
        creatorResult,
      ] = await Promise.all([
        supabase
          .from('posts')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),

        supabase
          .from('creator_membership_tiers')
          .select('id, tier_name, description, monthly_price, sort_order, status')
          .eq('creator_id', userId)
          .eq('status', 'active')
          .order('sort_order', { ascending: true }),

        supabase
          .from('creator_profiles')
          .select('verification_status, monetization_enabled')
          .eq('user_id', userId)
          .maybeSingle(),
      ])

      if (postsResult.error) throw postsResult.error
      if (tiersResult.error) throw tiersResult.error
      if (creatorResult.error) throw creatorResult.error

      const loadedPosts = postsResult.data || []
      const loadedTiers = tiersResult.data || []

      setTiers(loadedTiers)

      setCreatorVerified(
        creatorResult.data?.verification_status === 'verified' &&
        creatorResult.data?.monetization_enabled === true
      )

      let tierAccess = []

      if (loadedPosts.length > 0) {
        const { data, error: tierAccessError } = await supabase
          .from('post_tier_access')
          .select('post_id, tier_id')
          .in('post_id', loadedPosts.map(post => post.id))

        if (tierAccessError) throw tierAccessError

        tierAccess = data || []
      }

      const postsWithMedia = await Promise.all(
        loadedPosts.map(async post => {
          let mediaSignedUrl = null

          if (post.media_url) {
            const { data, error: mediaError } = await supabase.storage
              .from('post-media')
              .createSignedUrl(post.media_url, 3600)

            if (!mediaError) {
              mediaSignedUrl = data?.signedUrl || null
            }
          }

          return {
            ...post,
            media_signed_url: mediaSignedUrl,
            tier_ids: tierAccess
              .filter(item => item.post_id === post.id)
              .map(item => item.tier_id),
          }
        })
      )

      setPosts(postsWithMedia)
    } catch (err) {
      console.error('My posts loading error:', err)
      setError(err.message || 'Не удалось загрузить публикации')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true

    async function initialize() {
      const { data, error: authError } = await supabase.auth.getUser()

      if (!mounted) return

      if (authError || !data.user) {
        setError('Необходимо войти в аккаунт')
        setLoading(false)
        return
      }

      setUser(data.user)
      await loadData(data.user.id)
    }

    initialize()

    return () => {
      mounted = false
    }
  }, [loadData])

  const resetForm = () => {
    setForm(EMPTY_FORM)
    setSelectedFile(null)
    setEditingPost(null)
    setRemoveCurrentMedia(false)

    const fileInput = document.getElementById('my-post-media')
    if (fileInput) fileInput.value = ''
  }

  const updateForm = (field, value) => {
    setForm(previous => ({
      ...previous,
      [field]: value,
    }))
  }

  const handleTierChange = (tierId, checked) => {
    setForm(previous => ({
      ...previous,
      tier_ids: checked
        ? [...previous.tier_ids, tierId]
        : previous.tier_ids.filter(id => id !== tierId),
    }))
  }

  const handleFileChange = event => {
    const file = event.target.files?.[0]

    setError('')
    setSuccess('')

    if (!file) {
      setSelectedFile(null)
      return
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Поддерживаются JPG, PNG, WebP, MP4 и WebM')
      event.target.value = ''
      setSelectedFile(null)
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setError('Максимальный размер файла — 100 МБ')
      event.target.value = ''
      setSelectedFile(null)
      return
    }

    setSelectedFile(file)
    setRemoveCurrentMedia(false)
  }

  const uploadMedia = async (file, postId) => {
    const fileName = getFileName(file)
    const filePath = `${user.id}/${postId}/${fileName}`

    const { error: uploadError } = await supabase.storage
      .from('post-media')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type,
      })

    if (uploadError) throw uploadError

    return {
      path: filePath,
      type: file.type.startsWith('video/') ? 'video' : 'image',
    }
  }

  const handleSubmit = async event => {
    event.preventDefault()

    if (!user || saving) return

    setError('')
    setSuccess('')

    if (!form.content.trim()) {
      setError('Напишите текст публикации')
      return
    }

    if (form.content.trim().length > 10000) {
      setError('Максимальная длина текста — 10 000 символов')
      return
    }

    if (
      form.access_type === 'tiers' &&
      (!creatorVerified || form.tier_ids.length === 0)
    ) {
      setError('Выберите хотя бы один доступный тариф')
      return
    }

    if (
      form.access_type === 'free' &&
      form.tier_ids.length > 0
    ) {
      setError('У бесплатного поста не должно быть ограничений по тарифам')
      return
    }

    setSaving(true)

    let uploadedMediaPath = null

    try {
      const postId = editingPost?.id || crypto.randomUUID()

      let mediaUrl = editingPost?.media_url || null
      let mediaType = editingPost?.media_type || null

      if (selectedFile) {
        const uploaded = await uploadMedia(selectedFile, postId)

        uploadedMediaPath = uploaded.path
        mediaUrl = uploaded.path
        mediaType = uploaded.type
      } else if (removeCurrentMedia) {
        mediaUrl = null
        mediaType = null
      }

      const rpcName = editingPost ? 'update_post' : 'create_post'

      const { error: rpcError } = await supabase.rpc(rpcName, {
        p_post_id: postId,
        p_content: form.content.trim(),
        p_media_url: mediaUrl,
        p_media_type: mediaType,
        p_visibility: form.visibility,
        p_access_type: form.access_type,
        p_tier_ids: form.access_type === 'tiers' ? form.tier_ids : [],
        p_comments_visibility: form.comments_visibility,
        p_likes_visibility: form.likes_visibility,
      })

      if (rpcError) throw rpcError

      if (
        editingPost?.media_url &&
        editingPost.media_url !== mediaUrl
      ) {
        const { error: removeError } = await supabase.storage
          .from('post-media')
          .remove([editingPost.media_url])

        if (removeError) {
          console.error('Old media removal error:', removeError)
        }
      }

      resetForm()

      setSuccess(
        editingPost
          ? 'Публикация успешно обновлена'
          : 'Публикация успешно создана'
      )

      await loadData(user.id)
    } catch (err) {
      console.error('Post save error:', err)

      if (uploadedMediaPath) {
        await supabase.storage
          .from('post-media')
          .remove([uploadedMediaPath])
      }

      setError(err.message || 'Не удалось сохранить публикацию')
    } finally {
      setSaving(false)
    }
  }

  const startEditing = post => {
    setEditingPost(post)

    setForm({
      content: post.content || '',
      visibility: post.visibility || 'public',
      access_type: post.access_type || 'free',
      tier_ids: post.tier_ids || [],
      comments_visibility: post.comments_visibility || 'public',
      likes_visibility: post.likes_visibility || 'public',
    })

    setSelectedFile(null)
    setRemoveCurrentMedia(false)

    const fileInput = document.getElementById('my-post-media')
    if (fileInput) fileInput.value = ''

    setError('')
    setSuccess('')

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
  }

  const deletePost = async post => {
    if (!user || deletingId) return

    const confirmed = window.confirm(
      'Удалить эту публикацию? Это действие нельзя отменить.'
    )

    if (!confirmed) return

    setDeletingId(post.id)
    setError('')
    setSuccess('')

    try {
      const { error: deleteError } = await supabase
        .from('posts')
        .delete()
        .eq('id', post.id)
        .eq('user_id', user.id)

      if (deleteError) throw deleteError

      if (post.media_url) {
        const { error: mediaError } = await supabase.storage
          .from('post-media')
          .remove([post.media_url])

        if (mediaError) {
          console.error('Media deletion error:', mediaError)
        }
      }

      if (editingPost?.id === post.id) {
        resetForm()
      }

      setPosts(previous =>
        previous.filter(item => item.id !== post.id)
      )

      setSuccess('Публикация удалена')
    } catch (err) {
      console.error('Post deletion error:', err)
      setError(err.message || 'Не удалось удалить публикацию')
    } finally {
      setDeletingId(null)
    }
  }

  const getAccessLabel = post => {
    if (post.access_type === 'tiers') return 'Платные тарифы'

    return post.visibility === 'followers'
      ? 'Только подписчики'
      : 'Публичный пост'
  }

  if (loading) {
    return (
      <div className="my-posts-page">
        <div className="my-posts-loading">
          Загрузка публикаций...
        </div>
      </div>
    )
  }

  return (
    <div className="my-posts-page">
      <div className="my-posts-container">

        <div className="my-posts-header">
          <div>
            <h1>Мои публикации</h1>
            <p>Создавайте и управляйте своими постами</p>
          </div>

          <div className="my-posts-count">
            {posts.length} публикаций
          </div>
        </div>

        {error && (
          <div className="my-posts-alert my-posts-alert-error">
            {error}
          </div>
        )}

        {success && (
          <div className="my-posts-alert my-posts-alert-success">
            {success}
          </div>
        )}

        <section className="my-posts-create-card">
          <div className="my-posts-section-heading">
            <div>
              <h2>
                {editingPost ? 'Редактирование публикации' : 'Новая публикация'}
              </h2>
              <p>
                {editingPost
                  ? 'Измените текст, медиафайл и настройки доступа'
                  : 'Поделитесь текстом, изображением или видео'}
              </p>
            </div>

            {editingPost && (
              <button
                type="button"
                className="my-posts-secondary-btn"
                onClick={resetForm}
              >
                Отменить
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="my-posts-form">

            <div className="my-posts-field">
              <label htmlFor="my-post-content">
                Текст публикации
              </label>

              <textarea
                id="my-post-content"
                value={form.content}
                onChange={event =>
                  updateForm('content', event.target.value)
                }
                placeholder="О чём хотите рассказать?"
                maxLength={10000}
                rows={7}
                required
              />

              <div className="my-posts-character-count">
                {form.content.length} / 10000
              </div>
            </div>

            <div className="my-posts-field">
              <label htmlFor="my-post-media">
                Изображение или видео
              </label>

              <input
                id="my-post-media"
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                onChange={handleFileChange}
              />

              <small>
                JPG, PNG, WebP, MP4, WebM. Максимум 100 МБ.
              </small>

              {selectedFile && (
                <div className="my-posts-file-info">
                  Выбран файл: {selectedFile.name}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null)
                      const input = document.getElementById('my-post-media')
                      if (input) input.value = ''
                    }}
                  >
                    Убрать
                  </button>
                </div>
              )}

              {!selectedFile && editingPost?.media_url && (
                <div className="my-posts-current-media">
                  {editingPost.media_signed_url && (
                    editingPost.media_type === 'video' ? (
                      <video
                        src={editingPost.media_signed_url}
                        controls
                      />
                    ) : (
                      <img
                        src={editingPost.media_signed_url}
                        alt="Текущее медиа"
                      />
                    )
                  )}

                  <label className="my-posts-remove-media">
                    <input
                      type="checkbox"
                      checked={removeCurrentMedia}
                      onChange={event =>
                        setRemoveCurrentMedia(event.target.checked)
                      }
                    />
                    Удалить текущий медиафайл
                  </label>
                </div>
              )}
            </div>

            <div className="my-posts-settings-grid">

              <div className="my-posts-field">
                <label htmlFor="my-post-access">
                  Тип доступа
                </label>

                <select
                  id="my-post-access"
                  value={form.access_type}
                  onChange={event => {
                    const value = event.target.value

                    setForm(previous => ({
                      ...previous,
                      access_type: value,
                      tier_ids: value === 'free'
                        ? []
                        : previous.tier_ids,
                    }))
                  }}
                >
                  <option value="free">Бесплатный пост</option>
                  <option
                    value="tiers"
                    disabled={!creatorVerified || tiers.length === 0}
                  >
                    Доступ по платным тарифам
                  </option>
                </select>
              </div>

              {form.access_type === 'free' && (
                <div className="my-posts-field">
                  <label htmlFor="my-post-visibility">
                    Кто может видеть пост
                  </label>

                  <select
                    id="my-post-visibility"
                    value={form.visibility}
                    onChange={event =>
                      updateForm('visibility', event.target.value)
                    }
                  >
                    <option value="public">Все пользователи</option>
                    <option value="followers">Мои подписчики</option>
                  </select>
                </div>
              )}

            </div>

            {form.access_type === 'tiers' && (
              <div className="my-posts-tier-section">
                <h3>Доступные тарифы</h3>

                <p>
                  Пользователи выбранных тарифов и тарифов выше
                  смогут просматривать публикацию.
                </p>

                {!creatorVerified && (
                  <div className="my-posts-warning">
                    Для платных публикаций необходим подтверждённый
                    профиль автора с включённой монетизацией.
                  </div>
                )}

                {creatorVerified && tiers.length === 0 && (
                  <div className="my-posts-warning">
                    У вас пока нет активных тарифов.
                  </div>
                )}

                {tiers.map(tier => (
                  <label
                    key={tier.id}
                    className="my-posts-tier-option"
                  >
                    <input
                      type="checkbox"
                      checked={form.tier_ids.includes(tier.id)}
                      onChange={event =>
                        handleTierChange(tier.id, event.target.checked)
                      }
                    />

                    <span className="my-posts-tier-info">
                      <strong>{tier.tier_name}</strong>
                      <small>
                        {Number(tier.monthly_price).toLocaleString('ru-RU')} TMT / месяц
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            )}

            <div className="my-posts-settings-grid">

              <div className="my-posts-field">
                <label htmlFor="my-post-comments">
                  Кто может комментировать
                </label>

                <select
                  id="my-post-comments"
                  value={form.comments_visibility}
                  onChange={event =>
                    updateForm('comments_visibility', event.target.value)
                  }
                >
                  <option value="public">Все пользователи</option>
                  <option value="followers">Только подписчики</option>
                </select>
              </div>

              <div className="my-posts-field">
                <label htmlFor="my-post-likes">
                  Кто может видеть лайки
                </label>

                <select
                  id="my-post-likes"
                  value={form.likes_visibility}
                  onChange={event =>
                    updateForm('likes_visibility', event.target.value)
                  }
                >
                  <option value="public">Все пользователи</option>
                  <option value="followers">Только подписчики</option>
                </select>
              </div>

            </div>

            <div className="my-posts-form-actions">
              <button
                type="submit"
                className="my-posts-primary-btn"
                disabled={saving}
              >
                {saving
                  ? 'Сохранение...'
                  : editingPost
                    ? 'Сохранить изменения'
                    : 'Опубликовать'}
              </button>
            </div>

          </form>
        </section>

        <section className="my-posts-list-section">
          <div className="my-posts-section-heading">
            <div>
              <h2>Ваши публикации</h2>
              <p>Все созданные вами посты</p>
            </div>
          </div>

          {posts.length === 0 ? (
            <div className="my-posts-empty">
              <h3>Публикаций пока нет</h3>
              <p>Создайте свою первую публикацию выше.</p>
            </div>
          ) : (
            <div className="my-posts-list">
              {posts.map(post => (
                <article
                  className="my-posts-item"
                  key={post.id}
                >
                  <div className="my-posts-item-top">
                    <div className="my-posts-item-meta">
                      <span className="my-posts-access-label">
                        {getAccessLabel(post)}
                      </span>

                      <span className="my-posts-date">
                        {formatDate(post.created_at)}
                      </span>
                    </div>

                    <div className="my-posts-item-actions">
                      <button
                        type="button"
                        className="my-posts-edit-btn"
                        onClick={() => startEditing(post)}
                      >
                        Изменить
                      </button>

                      <button
                        type="button"
                        className="my-posts-delete-btn"
                        disabled={deletingId === post.id}
                        onClick={() => deletePost(post)}
                      >
                        {deletingId === post.id
                          ? 'Удаление...'
                          : 'Удалить'}
                      </button>
                    </div>
                  </div>

                  <div className="my-posts-item-content">
                    {post.content}
                  </div>

                  {post.media_signed_url && (
                    <div className="my-posts-item-media">
                      {post.media_type === 'video' ? (
                        <video
                          src={post.media_signed_url}
                          controls
                          preload="metadata"
                        />
                      ) : (
                        <img
                          src={post.media_signed_url}
                          alt="Медиа публикации"
                          loading="lazy"
                        />
                      )}
                    </div>
                  )}

                  {post.access_type === 'tiers' && (
                    <div className="my-posts-item-tiers">
                      <strong>Доступные тарифы:</strong>

                      {post.tier_ids.map(tierId => {
                        const tier = tiers.find(item => item.id === tierId)

                        return tier ? (
                          <span key={tierId}>
                            {tier.tier_name}
                          </span>
                        ) : null
                      })}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

      </div>
    </div>
  )
}
