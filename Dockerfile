# Gunakan Node.js 22 berbasis Alpine
FROM node:22-alpine
 
# Set environment
ENV NODE_ENV=production
 
# Direktori kerja di dalam container
WORKDIR /usr/src/app
 
# Salin file dependency terlebih dahulu (agar layer cache efisien)
COPY package*.json ./
 
# Install dependency production saja
RUN npm ci --omit=dev && npm cache clean --force
 
# Salin seluruh source code
COPY . .
 
# Jalankan sebagai user non-root (user "node" sudah tersedia di image)
RUN chown -R node:node /usr/src/app
USER node
 
# Port aplikasi
EXPOSE 3000
 
# Entry point aplikasi
CMD ["node", "app.js"]
