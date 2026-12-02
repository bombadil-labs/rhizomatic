import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, relative, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boundaryCards, sourceMap, tsDirectory } from './package-boundary-scan.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const ts=createRequire(join(root,tsDirectory,'package.json'))('typescript');
// Ids name a file by its key in the package map (SPEC-19 C-3); `source` and `definition` name the physical file.
const map=sourceMap({ts:join(root,tsDirectory),cards:boundaryCards(root)});
const keyOf=file=>map.byPath.get(resolve(file))?.key;
const inSource=d=>keyOf(d.getSourceFile().fileName)!==undefined;
const files=map.files.map(f=>f.path);
const program=ts.createProgram(files,{module:ts.ModuleKind.NodeNext,moduleResolution:ts.ModuleResolutionKind.NodeNext,target:ts.ScriptTarget.ES2022,skipLibCheck:true,customConditions:['rhizomatic-source']});
const checker=program.getTypeChecker();
const actual=[];
for(const file of files){
 const source=program.getSourceFile(file), mod=checker.getSymbolAtLocation(source);
 if(!mod)continue;
 for(const symbol of checker.getExportsOfModule(mod)){
  const original=symbol.flags&ts.SymbolFlags.Alias?checker.getAliasedSymbol(symbol):symbol;
  const declaration=original.declarations?.find(inSource);
  // A module that forwards an outside name is not its definition: the last source module
  // on the alias chain is.
  let forwarder;
  for(let at=symbol;at&&at.flags&ts.SymbolFlags.Alias;at=checker.getImmediateAliasedSymbol(at))forwarder=at.declarations?.find(inSource)?.getSourceFile().fileName??forwarder;
  const definedAt=declaration?declaration.getSourceFile().fileName:forwarder??file;
  const ownerFile=keyOf(definedAt);
  const owner=ownerFile.split('/')[0];
  actual.push({id:`ts:${keyOf(file)}:${symbol.name}`,owner:ownerFile.includes('/')?owner:'aggregate',symbol:symbol.name,source:relative(root,file),definition:relative(root,definedAt)});
  if(declaration && (ts.isClassDeclaration(declaration) || ts.isInterfaceDeclaration(declaration) || ts.isTypeAliasDeclaration(declaration))) {
   // getProperties on a union returns only common members. Every branch is public API.
   const properties=type=>type.isUnionOrIntersection()?type.types.flatMap(properties):type.getProperties();
   const type=checker.getTypeAtLocation(declaration);
   // A member name that several branches or declarations share takes, from all of them, the first
   // public declaration by file name and position, so the choice does not depend on visitation
   // order and a private declaration does not hide a public one.
   const members=new Map();
   for(const m of ts.isTypeAliasDeclaration(declaration)?properties(type):type.getProperties())members.set(m.name,[...(members.get(m.name)??[]),...(m.declarations??[])]);
   for(const [memberName,declarations] of members){
    const member={name:memberName};
    const memberDeclaration=declarations.filter(d=>inSource(d)&&!(d.name&&ts.isPrivateIdentifier(d.name))&&!d.modifiers?.some(m=>[ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ProtectedKeyword].includes(m.kind))).sort((a,b)=>a.getSourceFile().fileName<b.getSourceFile().fileName?-1:a.getSourceFile().fileName>b.getSourceFile().fileName?1:a.pos-b.pos)[0];
    if(!memberDeclaration)continue;
    const name=memberDeclaration.name&&ts.isComputedPropertyName(memberDeclaration.name)?memberDeclaration.name.getText():member.name;
    actual.push({id:`ts:${keyOf(file)}:${symbol.name}#${name}`,owner:ownerFile.includes('/')?owner:'aggregate',symbol:`${symbol.name}.${name}`,source:relative(root,file),definition:relative(root,memberDeclaration.getSourceFile().fileName)});
   }
   if(ts.isClassDeclaration(declaration))for(const member of declaration.members){
    if(!member.name || !member.modifiers?.some(m=>m.kind===ts.SyntaxKind.StaticKeyword) || member.modifiers?.some(m=>[ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ProtectedKeyword].includes(m.kind)))continue;
    const name=member.name.getText();
    actual.push({id:`ts:${keyOf(file)}:${symbol.name}#static:${name}`,owner:ownerFile.includes('/')?owner:'aggregate',symbol:`${symbol.name}.${name}`,source:relative(root,file),definition:relative(root,declaration.getSourceFile().fileName)});
   }
  }
 }
}
const path=join(root,'contracts/command/ts-exports.json');
const api=JSON.parse(readFileSync(join(root,'contracts/command/API.json'),'utf8')).contracts;
const documents={delta:'SPEC-1 Delta identity/JSON/CBOR; SPEC-8 container-neutral membership',syntax:'SPEC-2 serializable grammar and explicit binding rules',algebra:'SPEC-2 HView algebra',schema:'SPEC-3 registry name/hash lookup',resolve:'SPEC-2 evaluation and explicit governance', 'resolve-kernel':'SPEC-5 resolution policies and canonical View', 'schema-load':'SPEC-3 self-hosted definition loading',reactor:'SPEC-4 explicit reactor/materialization lifecycle and the SPEC-18 store-backed read',principal:'SPEC-14 explicit principal evidence/suppression',federation:'SPEC-6 explicit admission/durability/transport capabilities',storage:'SPEC-8 physical pack representation and the SPEC-18 store interface',derivation:'SPEC-13 caller-selected derivation/binding functions','command-data':'SPEC-15 closed signed description grammar',command:'SPEC-15 selected endpoint invocation'};
const facadeAliases=[{name:'MaterializationControlCasStore',module:'federation/materialization-control.ts'},{name:'EvidenceHView',module:'resolve/evidence.ts'}];
function classification(e){
 let contract;
 if(e.definition.endsWith('/command-data/codec.ts'))contract=['writeCommandDescription','commandDescriptionClaims'].includes(e.symbol)?'rhizomatic.command/1/request-construction':'rhizomatic.command/1/description-validation';
 if(e.definition.endsWith('/command/read-result.ts'))contract='rhizomatic.command/1/outcome-readback';
 if(e.definition.endsWith('/command/endpoint.ts'))contract=(e.symbol.startsWith('CommandBoot')||e.symbol.startsWith('CommandSigner'))?'rhizomatic.command/1/host-boot':'rhizomatic.command/1';
 if(e.symbol==='decodeView')contract='rhizomatic.resolve-kernel/view-codec/1';
 if(e.symbol==='verifyCanonicalDelta')contract='rhizomatic.delta/canonical-appearance/1';
 if(e.definition.endsWith('/schema-load/command-definitions.ts'))contract='rhizomatic.schema-load/exact-definition/1';
 if(e.definition.endsWith('/schema/command-program.ts'))contract='rhizomatic.schema/selected-program/1';
 if(['captureOrdinaryJournalSource','OrdinaryJournalCapture'].includes(e.symbol))contract='rhizomatic.federation/coherent-source/1';
 if(e.definition.endsWith('/syntax/reading-appearance.ts') || ['EvidenceCodecError','EvidenceCodecError.code','ReadingAppearanceLimits','ReadingAppearanceLimits.artifactBytes','ReadingAppearanceLimits.syntaxDepth','ReadingAppearanceLimits.syntaxNodes','DEFAULT_READING_APPEARANCE_LIMITS'].includes(e.symbol))contract='rhizomatic.syntax/reading-appearance/1';
 if(e.definition.endsWith('/algebra/hview-envelope.ts'))contract=e.symbol==='encodeHViewEnvelope'?'rhizomatic.hview-envelope/1/encode':e.symbol==='decodeHViewEnvelope'?'rhizomatic.hview-envelope/1/decode':'rhizomatic.hview-envelope/1';

 if(e.definition.endsWith('/command-data/materialization-codec.ts'))contract='rhizomatic.materialization/1/description';
 if(e.definition.endsWith('/reactor/materialization-control.ts'))contract='rhizomatic.materialization-control/1';
 if(e.definition.endsWith('/command/materialization-lifecycle.ts'))contract='rhizomatic.materialization/1/control-execute';
 if(e.definition.endsWith('/storage/materialization-store.ts'))contract='rhizomatic.materialization/1/control-store';
 if(e.definition.endsWith('/federation/materialization-source.ts'))contract='rhizomatic.materialization/1/capture';
 if(e.definition.endsWith('/command/materialization-result.ts'))contract='rhizomatic.materialization/1/outcome-readback';
 if(e.definition.endsWith('/command/materialization-preflight.ts')||e.definition.endsWith('/command/materialization-input.ts')||e.definition.endsWith('/command/materialization-values.ts'))contract='rhizomatic.materialization/1/input-preflight';
 if(e.definition.endsWith('/command/materialization-basis.ts')||e.definition.endsWith('/command/materialization-evidence.ts'))contract='rhizomatic.materialization/1/outcome-readback';
 if(e.definition.endsWith('/command/materialization-endpoint.ts'))contract=e.symbol==='MaterializationEndpoint.invoke'?'rhizomatic.materialization/gather/1':'rhizomatic.materialization/1/host-boot';
 if(['readMaterializationDefinitions','validateMaterializationProgram','validateMaterializationReading'].includes(e.symbol))contract='rhizomatic.materialization/gather/1';
 if(e.symbol==='evalMaterializationTerm'||e.definition.endsWith('/resolve/evaluation-budget.ts'))contract='rhizomatic.materialization/gather/1';
 if(e.symbol==='checkProgramWireSyntax')contract='rhizomatic.syntax/materialization-program-budget/1';
 const nativeMaterialization=(e.symbol.startsWith('MaterializationSourceCapability')||e.symbol.startsWith('MaterializationBoot')||contract==='rhizomatic.materialization/1/host-boot');
 const helperMaterialization=e.symbol==='decodeMaterializationSnapshotEvidence'||e.definition.includes('/command/materialization-')&&!['materialization-endpoint.ts','materialization-result.ts','materialization-preflight.ts'].some(n=>e.definition.endsWith(n))&& !e.symbol.startsWith('MaterializationInputBoot');
 const reexport=e.source!==e.definition;
 // A facade alias (SPEC-19 C-13) has the owner of its own module, so a contract that its members' definitions
 // give does not name it. Only the pinned aliases fall back to their owner's native contract.
 if(facadeAliases.some(f=>e.owner===f.module.split('/')[0]&&e.id.split(':')[2].split('#')[0]===f.name&&actual.some(r=>r.symbol===f.name&&r.definition.endsWith('/'+f.module))))contract=undefined;
 const named=api.find(c=>c.id===contract);
 return {...e,contract:contract??`rhizomatic.${e.owner}/native-api/1`,classification:reexport?'compatibility_reexport':nativeMaterialization||contract==='rhizomatic.command/1/host-boot'?'host_capability':helperMaterialization?'implementation_helper':named?'portable_contract':'native_extension',semantics:named?`${e.symbol}: ${named.semantics} ${named.requirements.join(', ')}; definition ${e.definition}.`:`Native ${e.owner} API ${e.symbol} implements ${documents[e.owner]??'aggregate owner-preserving exports'} at ${e.definition}. Native callbacks/options remain explicit caller inputs; this symbol does not advertise an additional serialized portable contract.${reexport?' Reexport preserves the defining owner.':''}`};
}
if(process.argv.includes('--adopt')){
 const old=(()=>{try{return JSON.parse(readFileSync(path,'utf8')).exports}catch{return[]}})();
 const known=new Map(old.map(e=>[e.id,e]));
 const live=new Map(actual.map(e=>[e.id,e]));
 const ordered=[...old.filter(e=>live.has(e.id)).map(e=>live.get(e.id)),...actual.filter(e=>!known.has(e.id))];
 const exports=ordered.map(classification);
 writeFileSync(path,JSON.stringify({format:'rhizomatic-semantic-api-inventory/1',witness:'ts',exports},null,2)+'\n');
}
const cards=JSON.parse(readFileSync(join(root,'contracts/command/BOUNDARIES.json'),'utf8'));
const owners=new Set(cards.cards.map(c=>c.id));
const contracts=new Set(cards.cards.map(c=>`rhizomatic.${c.id}/native-api/1`));
contracts.add('rhizomatic.aggregate/native-api/1');
for(const c of api)contracts.add(c.id);
const inventory=JSON.parse(readFileSync(path,'utf8')).exports;
function validateInventory(entries){
const known=new Map(entries.map(e=>[e.id,e]));
if(known.size!==entries.length)throw Error('duplicate export inventory entry');
for(const e of entries)if(!contracts.has(e.contract)||!cards.export_classifications.includes(e.classification)||!e.semantics||(!owners.has(e.owner)&&e.owner!=='aggregate')|| (e.contract!==`rhizomatic.${e.owner}/native-api/1`&&!api.find(c=>c.id===e.contract)?.owners.includes(e.owner)))throw Error(`invalid export contract/classification: ${e.id}`);
for(const e of actual){const k=known.get(e.id);if(!k)throw Error(`unclassified public export: ${e.id}`);if(!k.semantics||k.owner!==e.owner||k.definition!==e.definition)throw Error(`invalid export classification: ${e.id}`);known.delete(e.id);}
if(known.size)throw Error(`removed or changed exports: ${[...known.keys()].join(', ')}`);
}
validateInventory(inventory);
if(process.argv.includes("--self-test"))for(const [name,mutate] of [
 ['missing export',es=>es.pop()],['missing classification',es=>delete es[0].classification],
 ['missing contract',es=>delete es[0].contract],['unknown contract',es=>es[0].contract="unknown"],
 ['duplicate export',es=>es[1]=es[0]],['wrong contract owner',es=>es[0].contract='rhizomatic.command/1'],
 ['missing semantics',es=>delete es[0].semantics],
]){const broken=structuredClone(inventory);mutate(broken);let failed=false;try{validateInventory(broken)}catch{failed=true;}if(!failed)throw Error(`inventory negative accepted: ${name}`);console.log(`command-inventory-case:${name}`);}
console.log(`TS semantic inventory: ${actual.length} classified exported symbols (compiler-resolved aliases included).`);
