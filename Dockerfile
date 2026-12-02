# ---------- 1. frontend ----------
FROM node:24-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---------- 2. backend ----------
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api
WORKDIR /src
COPY nuget.config ./
COPY backend/HomeyDash.Api/HomeyDash.Api.csproj backend/HomeyDash.Api/
RUN dotnet restore backend/HomeyDash.Api/HomeyDash.Api.csproj
COPY backend/ backend/
RUN dotnet publish backend/HomeyDash.Api/HomeyDash.Api.csproj -c Release -o /app --no-restore /p:UseAppHost=false

# ---------- 3. runtime ----------
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=api /app ./
COPY --from=web /web/dist ./wwwroot
ENV ASPNETCORE_HTTP_PORTS=8080 \
    ConnectionStrings__Default="Data Source=/data/dash.db" \
    DOTNET_gcServer=0 \
    DOTNET_GCHeapHardLimit=0x10000000
VOLUME /data
EXPOSE 8080
# The aspnet image runs as the non-root "app" user (uid 1654); /data must be writable for it.
USER root
RUN mkdir -p /data && chown 1654:1654 /data
USER app
ENTRYPOINT ["dotnet", "HomeyDash.Api.dll"]
