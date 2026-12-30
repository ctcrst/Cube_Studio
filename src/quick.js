import Cube from 'cubejs';
import {moves,HOME,turn,parse,inverse,normalized,apply} from './core.js';

let solvedSide, ready=false;
function near(seed,visit){
  const q=[{s:seed,path:[]}];
  for(let j=0;j<q.length;j++){
    const {s,path}=q[j];
    const match=visit(s,path);
    if(match) return match;
    if(path.length<3) for(const m of moves) {
      if(m[0]===path.at(-1)?.[0]) continue;
      q.push({s:turn(s,m),path:[...path,m]});
    }
  }
}
export function quickSolve(raw){
  const start=normalized(raw);
  if(start===HOME) return [];
  // Avoid a two-phase detour on cases with six or fewer turns.
  if(!solvedSide){
    solvedSide=new Map();
    near(HOME,(s,path)=>{
      if(!solvedSide.has(s)) solvedSide.set(s,path.slice().reverse().map(inverse));
    });
  }
  const short=near(start,(s,path)=>solvedSide.has(s)?path.concat(solvedSide.get(s)):null);
  if(short) return short;
  if(!ready){Cube.initSolver();ready=true;}
  const cube=Cube.fromString(start);
  let result;
  try {result=parse(cube.solve(22));} catch {result=parse(cube.solve(30));}
  if(apply(start,result)!==HOME) throw Error('求解结果未通过复核。');
  return result;
}
