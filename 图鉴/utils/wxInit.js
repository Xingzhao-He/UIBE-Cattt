let boot
module.exports=(wx,env)=>boot||(boot=Promise.resolve().then(()=>wx.cloud.init({env,traceUser:false})).catch(e=>{boot=null;throw e}))
