
import { useState } from 'react'
import '../global.css'
import Sidebar from '../components/Sidebar'
import Header from '../components/Header'

export default function App({ Component, pageProps }) {
  const [isHovered, setIsHovered] = useState(false)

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

        <div style={{ paddingTop: '80px' }}>
          <Component {...pageProps} />
        </div>
      </div>
    </div>
  )
}
