\getenv app_password TRACTO_DB_PASSWORD
\getenv database POSTGRES_DB
CREATE ROLE tracto_app LOGIN PASSWORD :'app_password';
GRANT CONNECT, CREATE ON DATABASE :"database" TO tracto_app;
