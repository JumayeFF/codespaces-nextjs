import { useState } from 'react'
import '../global.css' // Убедись, что путь правильный (у тебя global.css в корне)
import Sidebar from '../components/Sidebar'
import Header from '../components/Header'

export default function App({ Component, pageProps }) {
  const [isHovered, setIsHovered] = useState(false) // Состояние вынесено сюда

  return (
    <div style={{ display: 'flex' }}>
      <Sidebar isHovered={isHovered} setIsHovered={setIsHovered} />
      
      <div style={{ 
        marginLeft: isHovered ? '250px' : '80px', // Контент тоже сдвигается
        width: '100%', 
        transition: 'margin 0.3s ease' 
      }}>
        <Header isHovered={isHovered} />
        <div style={{ paddingTop: '80px' }}>
          <Component {...pageProps} />
        </div>
      </div>
    </div>
  )
}