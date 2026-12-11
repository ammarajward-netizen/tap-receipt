#!/bin/bash
# Builds wt/, a Node copy of src/ for the tests: every src/*.js becomes wt/src/*.mjs with the Cloudflare-only imports swapped for Node ones.
R=$PWD; [ -d $R/project/src ] && R=$R/project; S=$R/src; W=$PWD/wt; rm -rf $W/src; mkdir -p $W/src
for f in $S/*.js; do
  b=$(basename $f .js)
  sed -e "s#^import { DurableObject } from 'cloudflare:workers';#class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}#" \
   -e "s#import ADMIN_HTML from './admin.html';#import {readFileSync as _rfA} from 'node:fs'; const ADMIN_HTML=_rfA(new URL('./admin.html',import.meta.url),'utf8');#" \
   -e "s#import SALES_HTML from './sales.html';#import {readFileSync as _rfS} from 'node:fs'; const SALES_HTML=_rfS(new URL('./sales.html',import.meta.url),'utf8');#" \
   -e "s#import BASE_CONFIG from '../config.json';#import BASE_CONFIG from '../config.json' with { type: 'json' };#" \
   -e "s#\(from '\./[a-z0-9-]*\)\.js'#\1.mjs'#" $f > $W/src/$b.mjs
done
cp $S/admin.html $W/src/admin.html; cp $S/sales.html $W/src/sales.html; cp $( [ -f $R/config.json ] && echo $R/config.json || echo $PWD/tests/config.base.json ) $W/config.json
