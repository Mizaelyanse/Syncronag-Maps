import { plain } from '../find';

/** Lista de defensivos da GCP (Global Coffee Platform), de setembro de 2026: é a que o Protocolo Gerações manda seguir.
 * Só os ingredientes que têm registro no Brasil, com o nome em português. Lista nova: troque aqui.
 * Óleo mineral fica de fora: a GCP fala do óleo de parafina pouco refinado, e não do adjuvante comum. Um agrônomo precisa confirmar. */
const NEVER = 'aldicarbe,fosfeto de aluminio,fosfeto de magnesio,fosfina,carbofurano,clorotalonil,endossulfam,brometo de metila,paraquate,terbufos,triazofos,alacloro,benomil,beta-ciflutrina,ciflutrina,bromoxinila,cadusafos,captafol,carbossulfano,diclorvos,dicofol,dissulfotom,dodina,etiona,etoprofos,fenamifos,oxido de fembutatina,hidroxido de fentina,acetato de fentina,fenpropatrina,fluazinam,folpete,formetanato,metamidofos,metidationa,metiocarbe,metomil,oxamil,parationa,parationa-metilica,forato,espirodiclofeno,sulfluramida,teflutrina,tolilfluanida,triclorfom,azociclotina'.split(',');
const LESS = '2,4-d,abamectina,acefato,acetocloro,acifluorfem,acrinatrina,alfa-cipermetrina,benfuracarbe,bentiavalicarbe,benzoato de emamectina,beta-cipermetrina,bifentrina,captana,carbaril,carbendazim,cianamida,cipermetrina,ciproconazol,clorantraniliprole,clorfenapir,clorfluazurom,clorpirifos,clotianidina,cresoxim-metilico,deltametrina,diafentiurom,dimetoato,dimoxistrobin,dinotefuram,diquate,diurom,epoxiconazol,esfenvalerato,espinetoram,espinosade,etofenproxi,fenitrotiona,fenpiroximato,fipronil,flubendiamida,flufenoxurom,flumetralina,flumioxazina,flupiradifurona,fosmete,fostiazato,gama-cialotrina,glifosato,glufosinato,halossulfurom,hexitiazoxi,hidroxido de cobre,imazalil,imidacloprido,indoxacarbe,iprodiona,isopirazam,isoxaflutol,lactofem,lambda-cialotrina,linurom,lufenurom,malationa,mancozebe,metaflumizone,metam,metiram,metribuzim,milbemectina,oxadiazona,oxifluorfem,pendimetalina,permetrina,pimetrozina,piraflufem,piridabem,pirimifos,procimidona,profenofos,profoxidim,propargito,propiconazol,propinebe,quizalofope-p-tefurilico,simazina,sulfoxaflor,tebuconazol,tetraconazol,tiabendazol,tiacloprido,tiametoxam,tiodicarbe,tiofanato,tolfenpyrad,triadimenol,triflumizol,trifluralina,zeta-cipermetrina'.split(',');

export type Limit = { /** nunca: a lista manda não usar. menos: reduzir até 2030. */ level: 'nunca' | 'menos'; name: string };
/** O ingrediente como palavra inteira: "cipermetrina" não pode achar dentro de outra. */
const has = (part: string, name: string) => { const i = part.indexOf(name), end = part[i + name.length]; return i >= 0 && (i === 0 || part[i - 1] === ' ') && (end === undefined || ' ,-('.includes(end)); };
/** O que a lista do café diz de um produto, pelo ingrediente ativo. Vazio não quer dizer permitido: só que não está na lista. */
export function limitsOf(ingredients: string): Limit[] {
  const out: Limit[] = [];
  for (const raw of ingredients.split(' + ')) {
    const part = plain(raw).trim(), never = NEVER.find((n) => has(part, n)), less = never ? undefined : LESS.find((n) => has(part, n));
    if (never || less) out.push({ level: never ? 'nunca' : 'menos', name: raw.trim().replace(/\s+[\d.,]+ .*$/, '') });
  }
  return out;
}
