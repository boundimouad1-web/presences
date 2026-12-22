from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg2://presences:presences@db:5432/presences"
    secret_key: str = "change-me"
    access_token_hours: int = 10
    timezone: str = "Africa/Casablanca"
    admin_username: str = "admin"
    admin_password: str = "Admin@2024!"
    late_alert_grace_minutes: int = 10
    cors_origins: str = "*"


settings = Settings()
