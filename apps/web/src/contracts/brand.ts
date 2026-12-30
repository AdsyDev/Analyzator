import type { BrandId, IsoDate, TenantId } from './common'

/** Rolurile din `membership_role` (baza de date). */
export const ROLES = ['agency_admin', 'strategist', 'account', 'client_viewer'] as const
export type Role = (typeof ROLES)[number]

/** Rolurile de agenție văd Administrare, statusurile editoriale și jurnalul de farmacovigilență. */
export function isAgencyRole(role: Role): boolean {
  return role !== 'client_viewer'
}

export interface SessionUser {
  id: string
  name: string
  email: string
  role: Role
  /** Organizația afișată (de ex. „AdSymphony", „STADA"). */
  organization: string
}

/** Tipul spațiului (decizia CJ): alege meniul și paginile. */
export const INTELLIGENCE_TYPES = ['brand', 'disease'] as const
export type IntelligenceType = (typeof INTELLIGENCE_TYPES)[number]

export interface Brand {
  id: BrandId
  tenant_id: TenantId
  /** Numele clientului (tenantului), pentru bara de context; `null` dacă nu a putut fi citit. */
  tenant_name: string | null
  /** Brandul unui client demonstrativ (decizia CA): toate cifrele lui sunt fictive, iar pagina o spune. */
  is_demo: boolean
  /** Lipsa înseamnă `brand`: așa sunt toate spațiile dinaintea deciziei CJ. */
  intelligence_type?: IntelligenceType
  name: string
  category: string | null
  domain: string | null
}

export const isDiseaseBrand = (brand: Pick<Brand, 'intelligence_type'> | null | undefined): boolean => brand?.intelligence_type === 'disease'

export interface Competitor {
  id: string
  name: string
  /** Eticheta stabilă din UI: C1, C2, C3. Culoarea urmează eticheta. */
  label: string
}

export interface CompetitorSet {
  brand_id: BrandId
  version: number
  effective_from: IsoDate
  competitors: Competitor[]
}
