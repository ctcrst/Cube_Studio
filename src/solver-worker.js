import {quickSolve} from './quick.js';
self.onmessage=e=>{
  try{self.postMessage({moves:quickSolve(e.data)})}
  catch{self.postMessage({error:true})}
};
