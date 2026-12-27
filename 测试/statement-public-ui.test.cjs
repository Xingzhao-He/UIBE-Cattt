'use strict'
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),p=require('node:path')
const root=p.resolve(__dirname,'../图鉴'),stem=root+'/pages/catCare/catCare',host='https://example-space.cdn.bspapp.com/',url=host+'test.xlsx'
const ev=(key,id,value)=>({currentTarget:{dataset:{key,id}},detail:{value}})
function mount(opts={}){
 const f={path:'wxfile://tmp/sample.xlsx',size:2345,name:'测试公示.xlsx'},state={revision:4,records:[],settings:{inquiry:'legacy private contact',posterEnabled:false},supportsStatements:true,statements:[],...opts.state},log=[],control={admin:true,confirm:true,...opts.control}
 const api={canManage:async()=>control.admin,asset:v=>typeof v==='string'&&v.startsWith(host)?v:'',read:async()=>state,uploadStatement:async file=>{log.push(['upload',file.path]);return {fileUrl:url,format:'xlsx',bytes:file.size}},saveStatement:async(revision,r)=>{log.push(['save',revision,{...r}]);a.equal(revision,state.revision);if(r.id)state.statements[state.statements.findIndex(x=>x.id===r.id)]=r;else state.statements.push({...r,id:'test_id'});state.revision++;return state},...opts.api}
 let page;const wx={chooseMessageFile:o=>{log.push(['picker',o.type,o.count,o.extension]);if(control.cancel)o.fail({errMsg:'chooseMessageFile:fail cancel'});else o.success({tempFiles:[control.file||f]})},showModal:o=>{log.push(['confirm',o.content]);o.success({confirm:control.confirm})},downloadFile:o=>{log.push(['download',o.url]);o.success({statusCode:control.status||200,tempFilePath:'wxfile://tmp/download'})},openDocument:o=>{log.push(['open',o.fileType,o.filePath]);o.success({errMsg:'ok'})},...opts.wx}
 vm.runInNewContext(fs.readFileSync(stem+'.js','utf8'),{Page:d=>page=d,wx,require:n=>n.endsWith('campusContent')?api:require(p.resolve(p.dirname(stem),n))});page.data=structuredClone(page.data);page.setData=function(v){Object.assign(this.data,v)};page.onLoad(opts.query||{})
 return {page,api,log,control,state}
}
test('公示文件入口位于标题旁；不再展示或编辑已废弃的志愿咨询',async()=>{
 const w=fs.readFileSync(stem+'.wxml','utf8'),about=fs.readFileSync(root+'/pages/about/about.wxml','utf8')
 a.match(w,/收支公示<\/view>[\s\S]{0,260}?上传公示文件/);a.match(w,/近期活动公示/);a.doesNotMatch(w+about,/志愿联系|志愿咨询|复制咨询文字|draftSettings.inquiry/);const {page}=mount();await page.onShow();a.equal('inquiry' in page.data.settings,false);a.equal(page.copyInquiry,undefined)
})
test('只有管理员可选单一文件；取消/超限/错格式/拒绝公开均零上传；确认后上传并读回，可修改同一公示',async()=>{
 const {page,control,log}=mount();await page.onShow();page.openEditor(ev('statement'));a.equal(page.data.editor,'statement')
 control.cancel=true;await page.selectStatement();a.equal(page.data.chosenFile,null);control.cancel=false
 for(const f of [{name:'bad.png',size:1},{name:'big.pdf',size:5242881}]){control.file={path:'wxfile://tmp/no',...f};await page.selectStatement();a.equal(page.data.chosenFile,null)}
 control.file=null;await page.selectStatement();a.equal(page.data.chosenFile.name,'测试公示.xlsx');page.form(ev('title',null,'11月收支'));page.form(ev('date',null,'2026-11-13'))
 control.confirm=false;await page.save();a.ok(!log.some(x=>x[0]==='upload'||x[0]==='save'));control.confirm=true;await page.save();a.equal(log.filter(x=>x[0]==='upload').length,1);a.equal(page.data.statements[0].title,'11月收支');a.equal(page.data.statements[0].format,'xlsx')
 page.openEditor(ev('statement','test_id'));page.form(ev('title',null,'11月收支公示'));await page.save();a.equal(page.data.statements.length,1);a.equal(page.data.statements[0].title,'11月收支公示');a.equal(log.filter(x=>x[0]==='upload').length,1)
 control.admin=false;await page.refresh();page.openEditor(ev('statement','test_id'));a.equal(page.data.editor,'');await page.selectStatement();a.ok(log.some(x=>x[0]==='confirm'&&x[1].includes('公开')))
})
test('普通同学可打开公示文件，下载失败不打开错误文件、可重试；旧后端和单猫页不写公示',async()=>{
 const record={id:'p',date:'2026-11-03',title:'11月公示',format:'pdf',bytes:134,fileUrl:host+'p.pdf'}
 const {page,control,log}=mount({state:{statements:[record]},control:{admin:false,status:403}});await page.onShow();await page.openStatement(ev('', 'p'));a.ok(!log.some(x=>x[0]==='open'));a.match(page.data.fileNotice,/重试/);control.status=200;await page.openStatement(ev('','p'));a.deepEqual(log.filter(x=>x[0]==='open'),[['open','pdf','wxfile://tmp/download']])
 for(const opts of [{query:{catId:'cat'},state:{statements:[record]}},{state:{supportsStatements:false}}]){const x=mount(opts);await x.page.onShow();x.page.openEditor(ev('statement'));a.equal(x.page.data.editor,'');a.equal(x.page.data.statements.length,0);a.equal(x.log.length,0)}
})
test('退出公示页以后，迟到的下载不再替用户打开文件',async()=>{
 const file={id:'j',date:'2026-11-03',title:'十一月',fileUrl:host+'j.pdf',format:'pdf',bytes:10}
 let release,opens=0
 const {page}=mount({state:{statements:[file]},wx:{downloadFile:o=>{release=()=>o.success({statusCode:200,tempFilePath:'wxfile://tmp/demo'})},openDocument:o=>{opens++;o.success({})}}})
 await page.onShow();const pending=page.openStatement(ev('','j'));page.onHide();release();await pending;a.equal(opens,0);a.equal(page.data.openingFile,'')
})
