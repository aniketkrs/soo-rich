export const NextResponse=Response;
export const after=()=>{};
export const usePathname=()=>location.hash.slice(1).split('?')[0]||'/';
export const useSearchParams=()=>new URLSearchParams(location.hash.split('?')[1]||'');
export const useRouter=()=>({push:path=>location.hash=path});
export default function Link({href,prefetch,...props}){
  return <a {...props} href={'#'+href}/>;
}
