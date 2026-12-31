/**
 * O nome, o logo, os contatos e o endereço da Syncronag nos papéis que as fazendas imprimem e compartilham.
 * Desligado por pedido do dono, enquanto a marca não está registrada: sai só a fazenda. Para voltar, basta trocar por `true`.
 */
export const PAPER_BRAND: boolean = false;
/** " Syncronag Maps", ou nada. */
export const paperName = (before = ', ') => (PAPER_BRAND ? `${before}Syncronag Maps` : '');
