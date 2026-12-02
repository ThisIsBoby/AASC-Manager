import { useEffect, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'

// « Tirer pour actualiser » maison : l'application installée sur l'écran d'accueil (iOS) n'a pas
// ce geste, et le comportement natif des navigateurs est désactivé (overscroll-behavior dans index.css)
// pour avoir le même geste partout.
const SEUIL = 70      // distance (px, après résistance) pour déclencher le rechargement
const MAX = 110

// Ignore les gestes commencés dans une fenêtre, le tiroir, ou une zone qui défile déjà.
function gesteIgnore(cible: EventTarget | null): boolean {
  if (document.body.style.position === 'fixed') return true // une fenêtre est ouverte
  let el = cible instanceof Element ? cible : null
  while (el && el !== document.body) {
    if (el.classList.contains('fixed')) return true
    if (el.scrollTop > 0) return true
    el = el.parentElement
  }
  return false
}

export function PullToRefresh() {
  const [tirage, setTirage] = useState(0)
  const [recharge, setRecharge] = useState(false)
  const depart = useRef<number | null>(null)
  const valeur = useRef(0)

  useEffect(() => {
    const debut = (e: TouchEvent) => {
      if (e.touches.length !== 1 || window.scrollY > 0 || gesteIgnore(e.target)) { depart.current = null; return }
      depart.current = e.touches[0].clientY
    }
    const deplacement = (e: TouchEvent) => {
      if (depart.current === null) return
      const dy = e.touches[0].clientY - depart.current
      if (dy <= 0 || window.scrollY > 0) { valeur.current = 0; setTirage(0); return }
      valeur.current = Math.min(MAX, dy * 0.5)
      setTirage(valeur.current)
    }
    const fin = () => {
      if (depart.current === null) return
      depart.current = null
      if (valeur.current >= SEUIL) {
        setRecharge(true)
        window.location.reload()
      } else {
        valeur.current = 0
        setTirage(0)
      }
    }
    window.addEventListener('touchstart', debut, { passive: true })
    window.addEventListener('touchmove', deplacement, { passive: true })
    window.addEventListener('touchend', fin)
    window.addEventListener('touchcancel', fin)
    return () => {
      window.removeEventListener('touchstart', debut)
      window.removeEventListener('touchmove', deplacement)
      window.removeEventListener('touchend', fin)
      window.removeEventListener('touchcancel', fin)
    }
  }, [])

  if (!tirage && !recharge) return null
  const pret = recharge || tirage >= SEUIL
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center lg:hidden"
      style={{ transform: `translateY(${(recharge ? SEUIL : tirage) - 20}px)`, transition: tirage ? 'none' : 'transform .2s' }}>
      <span className={`flex h-10 w-10 items-center justify-center rounded-full border border-aasc-line bg-aasc-ink shadow-card ${pret ? 'text-aasc-orange' : 'text-slate-400'}`}>
        <RotateCw size={20} className={recharge ? 'animate-spin' : ''} style={recharge ? undefined : { transform: `rotate(${tirage * 3}deg)` }} />
      </span>
    </div>
  )
}
