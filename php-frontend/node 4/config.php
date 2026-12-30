<?php
/**
 * Smart WeatherNet - Node 4 Configuration
 * Quaternary Telemetry Station (Field Station 4)
 * Path: php-frontend/node 4/config.php
 */

return [
    'id'          => '4',
    'code'        => 'NODE4',
    'name'        => 'Node 4 - Field Station',
    'short_name'  => 'Node 4',
    'station_tag' => '',
    'status'      => 'OFFLINE',
    'is_active'   => true,
    'has_data'    => false,

    'supabase'    => [
        'url'        => getenv('SUPABASE_URL_NODE4') ?: ($_ENV['SUPABASE_URL_NODE4'] ?? (getenv('VITE_SUPABASE_URL_NODE4') ?: ($_ENV['VITE_SUPABASE_URL_NODE4'] ?? ''))),
        'anon_key'   => getenv('SUPABASE_ANON_KEY_NODE4') ?: ($_ENV['SUPABASE_ANON_KEY_NODE4'] ?? (getenv('VITE_SUPABASE_ANON_KEY_NODE4') ?: ($_ENV['VITE_SUPABASE_ANON_KEY_NODE4'] ?? ''))),
        'secret_key' => getenv('SUPABASE_KEY_NODE4') ?: ($_ENV['SUPABASE_KEY_NODE4'] ?? ''),
    ],

    'location'    => [
        'campus'         => 'Station 4 (Field Station)',
        'address'        => 'Quaternary Telemetry Station, Sensor Grid Expansion, Karnataka, India',
        'latitude'       => null,
        'longitude'      => null,
        'coords_display' => '',
        'elevation'      => '28m ASL',
        'placement'      => 'Agricultural & Meteorological Field Sensor Mast'
    ],

    'tables'      => [
        'aqi_live'           => getenv('TABLE_AQI_LIVE_NODE4') ?: ($_ENV['TABLE_AQI_LIVE_NODE4'] ?? 'AQI_LIVE_NODE4'),
        'aqi_historical'     => getenv('TABLE_AQI_HISTORICAL_NODE4') ?: ($_ENV['TABLE_AQI_HISTORICAL_NODE4'] ?? 'AQI_NODE4'),
        'weather_live'          => getenv('TABLE_WEATHER_LIVE_NODE4') ?: ($_ENV['TABLE_WEATHER_LIVE_NODE4'] ?? (getenv('TABLE_SOIL_LIVE_NODE4') ?: ($_ENV['TABLE_SOIL_LIVE_NODE4'] ?? 'SOIL_LIVE_NODE4'))),
        'weather_historical'    => getenv('TABLE_WEATHER_HISTORICAL_NODE4') ?: ($_ENV['TABLE_WEATHER_HISTORICAL_NODE4'] ?? (getenv('TABLE_SOIL_HISTORICAL_NODE4') ?: ($_ENV['TABLE_SOIL_HISTORICAL_NODE4'] ?? 'SOIL_NODE4'))),
        'visibility_live'       => getenv('TABLE_VISIBILITY_LIVE_NODE4') ?: ($_ENV['TABLE_VISIBILITY_LIVE_NODE4'] ?? 'VISIBILITY_LIVE_NODE4'),
        'visibility_historical' => getenv('TABLE_VISIBILITY_HISTORICAL_NODE4') ?: ($_ENV['TABLE_VISIBILITY_HISTORICAL_NODE4'] ?? 'VISIBILITY_NODE4'),
        'forecast_24h'          => getenv('TABLE_FORECAST_NODE4') ?: ($_ENV['TABLE_FORECAST_NODE4'] ?? 'aqi_forecasts_node4_24h'),
    ],

    'sensors'     => [
        'pm25'              => 'Laser Dust Sensor (PM2.5)',
        'pm10'              => 'Laser Dust Sensor (PM10)',
        'co'                => 'CO Gas Sensor',
        'no2'               => 'NO2 Gas Sensor',
        'o3'                => 'Ozone Gas Sensor',
        'soil_temperature'  => 'DS18B20 Subsurface Soil Temperature Sensor',
        'soil_humidity'     => 'Capacitive Soil Moisture Sensor (Volumetric %)',
        'soil_ph'           => 'Industrial Digital Soil pH Electrode Sensor (0-14 pH)',
        'soil_conductivity' => 'Soil Electrical Conductivity Probe (µS/cm)',
        'wind_speed'        => 'Digital Anemometer',
        'wind_gust'         => 'Peak Wind Gust Sensor',
        'wind_direction'    => 'Wind Vane',
        'rain_gauge'        => 'Tipping Bucket Rain Gauge',
        'pressure'          => 'BME280 Barometric Pressure Sensor',
        'uv_index'          => 'Solar UV Sensor'
    ],

    'description' => 'Secondary field telemetry node operational with real-time air quality and soil subsurface telemetry.'
];
