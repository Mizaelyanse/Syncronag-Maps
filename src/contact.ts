/** Como falar com a Syncronag, nos documentos e na conferência. */
export const MAIL = 'syncronag@outlook.com', PHONE = '(19) 99517-1628';
export const whats = (text: string) => `https://wa.me/5519995171628?text=${encodeURIComponent(text)}`;
export const mailTo = (subject: string) => `mailto:${MAIL}?subject=${encodeURIComponent(subject)}`;
/** WhatsApp de um cliente. O número vem do cadastro, com DDD. */
export const whatsTo = (phone: string, text: string) => { const d = phone.replace(/\D/g, ''); return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(text)}`; };
