/** Token fals pentru testele handlerelor: nume lizibil și un payload cu `aal`, ca într-un JWT. Fără semnătură reală. */
export const fakeJwt = (name: string, aal: 'aal1' | 'aal2' = 'aal2'): string => `${name}.${btoa(JSON.stringify({ aal }))}.semnatura`
