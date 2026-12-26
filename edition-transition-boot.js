// Parser-blocking on the homepage and edition pages only. Links remain ordinary
// navigations: no fetch/DOM replacement, click interception or navigation delay.
(()=>{
 if(location.hash==='#editions')document.documentElement.classList.add('edition-anchor-entry');
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const editionPath=path=>/^\/editions\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(path);
 const path=value=>{try{return new URL(value,location.href).pathname}catch{return ''}};
 const isPair=(from,to)=>(from==='/'&&editionPath(to))||(editionPath(from)&&to==='/');
 // Only the chosen issue becomes a separate snapshot. Leave neighbouring
 // covers attached to the shelf, including on return from a later issue.
 function animatePair(event,from,to,returning=false){
  const transition=event.viewTransition;
  if(reduced()||!isPair(from,to)){transition.skipTransition();return;}
  const root=document.documentElement;
  const shelf=document.querySelector('.editions-gallery');
  let chosen;
  if(shelf){
   const issue=from==='/'?to:from;
   chosen=[...shelf.querySelectorAll('a.edition-card')].find(card=>path(card.href)===issue);
   if(!chosen){transition.skipTransition();return;}
   const viewport=shelf.getBoundingClientRect(),card=chosen.getBoundingClientRect();
   if(returning&&location.hash==='#editions'){
    if(card.left<viewport.left||card.right>viewport.right){
     shelf.scrollBy({left:card.left-viewport.left,behavior:'instant'});
    }
   }else if(card.bottom<=0||card.top>=innerHeight||card.right<=viewport.left||card.left>=viewport.right){
    transition.skipTransition();return;
   }
   chosen.classList.add('edition-transition-match');
  }
  root.classList.add('edition-native-transition');
  const cleanup=()=>{
   window.removeEventListener('pageshow',cleanup);
   chosen?.classList.remove('edition-transition-match');
   root.classList.remove('edition-native-transition');
  };
  transition.finished.then(cleanup,cleanup);
  if(!returning)window.addEventListener('pageshow',cleanup,{once:true});
 }
 addEventListener('pageswap',event=>{
  if(event.viewTransition)animatePair(event,location.pathname,path(event.activation?.entry?.url||''));
 });
 addEventListener('pagereveal',event=>{
  if(!event.viewTransition){
   if(editionPath(location.pathname)&&!reduced())document.documentElement.classList.add('edition-fallback-arrival');
   return;
  }
  const from=path(window.navigation?.activation?.from?.url||document.referrer);
  animatePair(event,from,location.pathname,true);
 });
 // Older browsers keep navigation intact and reveal the destination gently.
 if(!('onpagereveal' in window)&&editionPath(location.pathname)&&!reduced())document.documentElement.classList.add('edition-fallback-arrival');
})();
