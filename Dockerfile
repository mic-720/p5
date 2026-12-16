# Builds the API and browser game for hosts that build from the repository (for example Render).
# The supplied Containerfile needs a local `dotnet publish` first; this file runs the publish itself.

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish Api/Api.csproj -c Release -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out .

# Render routes traffic to the port the app listens on; 10000 is Render's default.
# STORE=memory keeps no data between restarts. Use STORE=sqlite with GAME_DB on a mounted disk to keep it.
ENV ASPNETCORE_URLS=http://0.0.0.0:10000 \
    STORE=memory
EXPOSE 10000

ENTRYPOINT ["dotnet", "Api.dll"]
