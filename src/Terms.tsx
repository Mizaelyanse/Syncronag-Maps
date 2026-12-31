import { truth } from './blame';
import { Brand } from './Brand';
import { useState } from 'react';
import { Modal } from './Access';
import { cloud } from './cloud';

/** Versão do texto, gravada junto com o aceite. Mudar não pede aceite de novo. */
const EDITION = '2026-12-30';

function Text() {
  return (
    <div className="terms" tabIndex={0}>
      <h2>Termos de uso</h2>
      <p>O Syncronag Maps é um sistema da <b>Syncronag Inova Simples (I.S.)</b>, CNPJ 70.891.530/0001-52, de Pirassununga, SP. Ele mostra os talhões, as culturas e os trajetos da fazenda sobre imagens de satélite.</p>
      <ul>
        <li>O acesso é liberado por empresa. O usuário e a senha são pessoais e não devem ser compartilhados.</li>
        <li>Os mapas e as informações cadastradas são da empresa que os criou.</li>
        <li>Áreas, posições e trajetos são aproximados. O GPS erra alguns metros, e as imagens de satélite podem ser antigas. Não use o sistema como medição oficial, georreferenciamento, prova de divisa ou documento de propriedade.</li>
        <li>Ao navegar, siga a sinalização e as condições do local. O trajeto mostra um caminho cadastrado pela empresa e não garante que ele esteja livre ou seguro.</li>
        <li>As imagens de satélite são da Esri e de seus fornecedores. Não é permitido extrair, copiar em massa ou redistribuir essas imagens.</li>
        <li>O acesso pode ser bloqueado pela Diretoria ou Coordenadoria da empresa, pelo Escritório, no caso de operadores e visitantes, ou pelo suporte.</li>
      </ul>

      <h2>Política de privacidade</h2>
      <h3>Dados que usamos</h3>
      <ul>
        <li><b>Cadastro:</b> nome, usuário e empresa. Da empresa, também proprietário, responsável, telefone, e-mail, endereço e CNPJ ou CPF, quando informados.</li>
        <li><b>Mapas:</b> talhões, culturas, safras, observações e trajetos.</li>
        <li><b>Análises de solo:</b> o laudo em PDF que o Escritório enviar, com os nomes e o endereço escritos nele, só o Escritório e a chefia abrem. Os resultados aparecem para a empresa na ficha do talhão. O arquivo é lido no próprio aparelho.</li>
        <li><b>Ordens de serviço e estoque:</b> nome e cargo dos funcionários da fazenda, salário, máquinas, produtos, horários e serviços feitos, quando a empresa cadastrar. O salário e os custos só o Escritório, a Diretoria e a Coordenadoria veem. O operador e o visitante, não. Quem cadastra um funcionário deve avisar a ele que o serviço fica registrado.</li>
        <li><b>TV da fazenda:</b> a tela que o Escritório ligar mostra, sem login, os mapas e o que ele escolher, e a velocidade do serviço em andamento. O nome de quem trabalha, o salário e o custo não aparecem. A foto da pessoa só aparece se ela autorizar por escrito e se a empresa ligar a opção. Ele desliga a TV quando quiser.</li>
        <li><b>Telefone e ocorrências:</b> o telefone das pessoas, quando informado, para ligar em caso de acidente, e o aviso de máquina quebrada, chuva ou acidente, com a hora, o lugar e quem avisou.</li>
        <li><b>Relatório enviado ao suporte:</b> quando o Escritório manda, o desenho, os horários e o recado do serviço vão para nós, só para ajudar a resolver o problema.</li>
        <li><b>Registro de atividades:</b> entradas no sistema, criações, alterações e exclusões, com nome, data e hora. A Diretoria, a Coordenadoria e o Escritório da empresa, e o nosso suporte, podem consultar.</li>
        <li><b>Uso e aparelhos:</b> data do último uso, versão do sistema e em quais aparelhos a conta está aberta. Você vê e encerra os seus em Minha conta.</li>
        <li><b>Relatório de erro:</b> quando o sistema falha, a mensagem técnica, a versão e o modelo do aparelho vão para o suporte, sem dados da fazenda. Saem em 30 dias.</li>
        <li><b>Recuperação de acesso:</b> nome, cargo, WhatsApp e e-mail que você informar ao pedir uma senha nova. Usados só para devolver o acesso e apagados em 30 dias.</li>
        <li><b>Pedido de acesso:</b> nome, telefone, fazenda, cidade e o que você escrever na página de apresentação. Usados só para falar com você e apagados em até 180 dias.</li>
        <li><b>Leitura de notificações:</b> quais avisos cada usuário já abriu.</li>
      </ul>
      <h3>Localização</h3>
      <ul>
        <li>Sua posição é usada no aparelho, para mostrar a bolinha azul e guiar pelo trajeto. Ela não é enviada para nós nem mostrada a outras pessoas, fora as exceções abaixo.</li>
        <li>A exceção é a ferramenta <b>Gravar trajeto</b>, usada só por quem edita os mapas. O caminho percorrido é gravado, inclusive com a tela apagada, e uma notificação avisa durante a gravação. Ao salvar, ele vira o trajeto da empresa.</li>
        <li>A outra exceção é o <b>Acompanhamento de serviço</b>, quando a empresa usa. Do Iniciar ao Parar, inclusive com a tela apagada, a posição de quem executa vai para o servidor e o Escritório e a chefia veem onde a pessoa está. Fora do serviço, não. Guardamos o desenho do que foi feito no talhão, e a posição do momento, que some ao parar. Guardamos também a hora, a precisão e a velocidade de cada trecho, em lugar separado, que só o Escritório e a chefia leem. Elas servem para o relatório do serviço, e não para dar nota à pessoa. Se o operador aceitar receber aviso de serviço novo, guardamos o endereço de aviso do celular dele, que é apagado ao sair da conta. A empresa deve avisar os funcionários.</li>
        <li>Você pode retirar a permissão de localização nas configurações do celular.</li>
      </ul>
      <h3>Com quem os dados passam</h3>
      <ul>
        <li><b>Supabase:</b> guarda os dados do sistema, em servidores em São Paulo.</li>
        <li><b>Esri:</b> fornece as imagens de satélite e recebe a região do mapa que está na tela e o endereço de internet do aparelho.</li>
        <li><b>Notícias na TV:</b> os títulos vêm da Conab e do Ministério da Agricultura, buscados pelo nosso servidor. Nada da fazenda é enviado a eles.</li>
        <li><b>GitHub:</b> hospeda o site e o arquivo do aplicativo.</li>
        <li><b>Google Maps:</b> só se você tocar em "Abrir no Google Maps".</li>
      </ul>
      <p>Não vendemos dados e não mostramos anúncios.</p>
      <h3>Por quanto tempo</h3>
      <p>Os dados ficam guardados enquanto a empresa usar o sistema. O aparelho mantém uma cópia para funcionar sem internet, apagada ao sair da conta. Também guardamos cópias de segurança dos mapas, das ordens de serviço, do estoque e das análises de solo por 14 dias, e o que é apagado do mapa por 30 dias, para recuperar algo perdido.</p>
      <h3>Exclusão</h3>
      <ul>
        <li>Você pede a exclusão do seu perfil em <b>Minha conta</b>. A Diretoria ou Coordenadoria exclui as pessoas do Escritório, e pede a exclusão da empresa. Operadores e visitantes, o Escritório também exclui. O acesso de visitante dura até 72 horas e é apagado sozinho depois do prazo.</li>
        <li>Quando a exclusão é confirmada, o acesso acaba na hora. Os dados saem do sistema em 30 dias. Esse prazo protege contra exclusão por engano, e até o fim dele é possível desfazer.</li>
        <li>Ao excluir uma pessoa, o histórico do que ela fez continua com a empresa, sem o nome dela. Ao excluir a empresa, sai tudo: mapas, usuários e histórico.</li>
      </ul>
      <h3>Seus direitos</h3>
      <p>Pela Lei Geral de Proteção de Dados (Lei 13.709/2018), você pode pedir acesso, correção ou exclusão dos seus dados. Fale com a Diretoria ou Coordenadoria da sua empresa, ou conosco:</p>
      <ul>
        <li>E-mail: <a href="mailto:syncronag@outlook.com">syncronag@outlook.com</a></li>
        <li>WhatsApp: <a href="https://wa.me/5519995171628" target="_blank" rel="noreferrer">(19) 99517-1628</a></li>
        <li>Instagram: <a href="https://www.instagram.com/syncronag/" target="_blank" rel="noreferrer">@syncronag</a></li>
      </ul>
      <p>Diretoria e Coordenadoria aceitam uma vez, em nome da empresa, e orientam as pessoas que cadastrarem. Se este texto mudar, avisamos nas novidades da atualização, e a versão atual fica sempre no menu e na tela de entrada. Versão de {EDITION.split('-').reverse().join('/')}.</p>
    </div>
  );
}

/** Aparece uma vez para cada pessoa da Diretoria e da Coordenadoria, no primeiro acesso. O aceite fica no usuário, no servidor, e vale em qualquer aparelho. */
export function TermsScreen({ onDone, onExit }: { onDone: () => Promise<void>; onExit: () => void }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function accept() {
    setBusy(true);
    setError('');
    const { error } = await cloud!.rpc('registrar_aceite', { versao: EDITION });
    if (error) setError(truth('Não consegui registrar. Verifique a internet e tente de novo.'));
    else await onDone();
    setBusy(false);
  }
  return (
    <div className="login">
      <form className="wide" onSubmit={(e) => { e.preventDefault(); accept(); }}>
        <div className="terms-head"><Brand size={44} /><h1>Antes de começar</h1></div>
        <Text />
        <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />Li e aceito os termos de uso e a política de privacidade, em nome da empresa</label>
        {error && <p className="warn" role="alert">{error}</p>}
        <button className="primary" disabled={!ok || busy}>{busy ? 'Registrando' : 'Aceitar e continuar'}</button>
        <button type="button" className="link" disabled={busy} onClick={onExit}>Sair</button>
      </form>
    </div>
  );
}

export function TermsDialog({ onClose }: { onClose: () => void }) {
  return <Modal title="Termos e privacidade" onClose={onClose}><Text /><div className="row"><button onClick={onClose}>Fechar</button></div></Modal>;
}
