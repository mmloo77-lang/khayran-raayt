FROM node:24-bookworm-slim
WORKDIR /srv/khayran
ENV NODE_ENV=production \
    APP_PORT=3000 \
    APP_DATABASE=/srv/khayran/data/khayran.sqlite
RUN install -d -m 0700 -o node -g node /srv/khayran/data
COPY --chown=node:node app/ ./app/
USER node
EXPOSE 3000
VOLUME ["/srv/khayran/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.APP_PORT+'/api/account').then(r=>r.json()).then(r=>{if(r.account!==null)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "app/server.mjs"]
