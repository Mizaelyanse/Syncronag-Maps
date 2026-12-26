/** Como falar com a Syncronag, nos documentos e na conferência. */
export const MAIL = 'syncronag@outlook.com', PHONE = '(19) 99517-1628';
export const whats = (text: string) => `https://wa.me/5519995171628?text=${encodeURIComponent(text)}`;
export const mailTo = (subject: string) => `mailto:${MAIL}?subject=${encodeURIComponent(subject)}`;
