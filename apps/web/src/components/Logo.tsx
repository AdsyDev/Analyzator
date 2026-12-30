import logo from '../assets/logo.svg'
import mark from '../assets/mark.svg'

/** Sigla Analyzator, albă: stă doar pe fundalul Noapte (bara laterală, autentificare). Pe rândul restrâns rămâne doar „a”. */
export function Logo({ compact = false, className }: { compact?: boolean; className?: string }) {
  return compact ? <img src={mark} alt="Analyzator" width={26} height={26} className={className} /> : <img src={logo} alt="Analyzator" width={150} height={32} className={className} />
}
