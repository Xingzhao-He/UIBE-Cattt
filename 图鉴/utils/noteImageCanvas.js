'use strict';

function failure(code){return Object.assign(new Error(code),{code});}

// One queue owns the component's real Canvas 2D node. The caller validates and
// deletes successful exports; only abandoned, late exports are removed here.
function createNoteImageCanvas(host,platform){
  let closed=false,tail=Promise.resolve(),cancel=null;
  function run(path,options){
    if(closed)return Promise.reject(failure('IMAGE_CONTEXT_CLOSED'));
    const width=options&&options.width,height=options&&options.height;
    if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width*height>48e6)
      return Promise.reject(failure('IMAGE_DIMENSIONS_INVALID'));
    const quality=Number.isFinite(options.quality)?Math.max(0,Math.min(1,options.quality)):.85;
    return new Promise((resolve,reject)=>{
      let done=false,image=null,loaded=false,delivered='';
      const removed=new Set();
      const timer=setTimeout(()=>finish(failure('IMAGE_PROCESS_TIMEOUT')),15000);
      const abort=()=>finish(failure('IMAGE_CONTEXT_CLOSED'));
      cancel=abort;
      function finish(error,value){
        if(done)return;
        done=true;clearTimeout(timer);
        if(image){image.onload=null;image.onerror=null;}
        if(cancel===abort)cancel=null;
        if(error)reject(error);else resolve(value);
      }
      function removeOrphan(filePath){
        if(typeof filePath!=='string'||!filePath||filePath===path||filePath===delivered||removed.has(filePath))return;
        removed.add(filePath);
        try{platform.getFileSystemManager().unlink({filePath,fail(){}});}catch(_){}
      }
      try{
        if(!host||typeof host.createSelectorQuery!=='function'||!platform||typeof platform.canvasToTempFilePath!=='function'){
          finish(failure('IMAGE_CANVAS_UNAVAILABLE'));return;
        }
        host.createSelectorQuery().select('#note-image-canvas').fields({node:true,size:true}).exec(result=>{
          if(done)return;
          const canvas=result&&result[0]&&result[0].node;
          if(!canvas||typeof canvas.createImage!=='function'||typeof canvas.getContext!=='function'){
            finish(failure('IMAGE_CANVAS_UNAVAILABLE'));return;
          }
          try{
            canvas.width=width;canvas.height=height;
            const context=canvas.getContext('2d');
            image=canvas.createImage();
            image.onload=()=>{
              if(done||loaded)return;
              loaded=true;
              try{
                context.clearRect(0,0,width,height);
                context.fillStyle='#ffffff';context.fillRect(0,0,width,height);
                context.drawImage(image,0,0,width,height);
                platform.canvasToTempFilePath({canvas,x:0,y:0,width,height,destWidth:width,destHeight:height,fileType:'jpg',quality,
                  success(result){
                    const filePath=result&&result.tempFilePath;
                    if(done){removeOrphan(filePath);return;}
                    if(typeof filePath!=='string'||!filePath){finish(failure('IMAGE_EXPORT_FAILED'));return;}
                    delivered=filePath;finish(null,filePath);
                  },
                  fail(){finish(failure('IMAGE_EXPORT_FAILED'));}
                },host);
              }catch(_){finish(failure('IMAGE_EXPORT_FAILED'));}
            };
            image.onerror=()=>finish(failure('IMAGE_DECODE_FAILED'));
            image.src=path;
          }catch(_){finish(failure('IMAGE_DECODE_FAILED'));}
        });
      }catch(_){finish(failure('IMAGE_CANVAS_UNAVAILABLE'));}
    });
  }
  function exportJpeg(path,options){
    const task=tail.then(()=>run(path,options));
    tail=task.catch(()=>{});
    return task;
  }
  function dispose(){closed=true;if(cancel)cancel();}
  return {exportJpeg,dispose};
}

module.exports={createNoteImageCanvas};
