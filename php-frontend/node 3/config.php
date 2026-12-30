<?php
/**
 * Smart WeatherNet - Node 3 Configuration
 * Tertiary Telemetry Station (Field Station 3)
 * Path: php-frontend/node 3/config.php
 */

return [
    'id'          => '3',
    'code'        => 'NODE3',
    'name'        => 'Node 3 - Field Station',
    'short_name'  => 'Node 3',
    'station_tag' => '',
    'status'      => 'ONLINE',
    'is_active'   => true,
    'has_data'    => true,

    'supabase'    => [
        'url'        => getenv('SUPABASE_URL_NODE3') ?: ($_ENV['SUPABASE_URL_NODE3'] ?? (getenv('VITE_SUPABASE_URL_NODE3') ?: ($_ENV['VITE_SUPABASE_URL_NODE3'] ?? 'https://nahabhzcaeppbteuxogg.supabase.co'))),
        'anon_key'   => getenv('SUPABASE_ANON_KEY_NODE3') ?: ($_ENV['SUPABASE_ANON_KEY_NODE3'] ?? (getenv('VITE_SUPABASE_ANON_KEY_NODE3') ?: ($_ENV['VITE_SUPABASE_ANON_KEY_NODE3'] ?? 'sb_publishable_RXM8H-D8m6qWz2Yy2xA6VQ_TjxxY3bJ'))),
        'secret_key' => getenv('SUPABASE_KEY_NODE3') ?: ($_ENV['SUPABASE_KEY_NODE3'] ?? ''),
    ],

    'location'    => [
        'campus'         => 'Station 3 (Field Station)',
        'address'        => 'Tertiary Telemetry Station, Sensor Grid Expansion, Karnataka, India',
        'latitude'       => null,
        'longitude'      => null,
        'coords_display' => '',
        'elevation'      => '28m ASL',
        'placement'      => 'Agricultural & Meteorological Field Sensor Mast'
    ],

    'tables'      => [
        'aqi_live'                 => getenv('TABLE_AQI_LIVE_NODE3') ?: ($_ENV['TABLE_AQI_LIVE_NODE3'] ?? 'AQI_LIVE_NODE3'),
        'aqi_historical'           => getenv('TABLE_AQI_HISTORICAL_NODE3') ?: ($_ENV['TABLE_AQI_HISTORICAL_NODE3'] ?? 'AQI_NODE3'),
        'weather_live'             => getenv('TABLE_WEATHER_LIVE_NODE3') ?: ($_ENV['TABLE_WEATHER_LIVE_NODE3'] ?? (getenv('TABLE_SOIL_LIVE_NODE3') ?: ($_ENV['TABLE_SOIL_LIVE_NODE3'] ?? 'SOIL_LIVE_NODE3'))),
        'weather_historical'       => getenv('TABLE_WEATHER_HISTORICAL_NODE3') ?: ($_ENV['TABLE_WEATHER_HISTORICAL_NODE3'] ?? (getenv('TABLE_SOIL_HISTORICAL_NODE3') ?: ($_ENV['TABLE_SOIL_HISTORICAL_NODE3'] ?? 'SOIL_NODE3'))),
        'other_weather_live'       => getenv('TABLE_OTHER_WEATHER_LIVE_NODE3') ?: ($_ENV['TABLE_OTHER_WEATHER_LIVE_NODE3'] ?? 'WEATHER_LIVE_NODE3'),
        'other_weather_historical' => getenv('TABLE_OTHER_WEATHER_HISTORICAL_NODE3') ?: ($_ENV['TABLE_OTHER_WEATHER_HISTORICAL_NODE3'] ?? 'WEATHER_NODE3'),
        'visibility_live'          => getenv('TABLE_VISIBILITY_LIVE_NODE3') ?: ($_ENV['TABLE_VISIBILITY_LIVE_NODE3'] ?? 'VISIBILITY_LIVE_NODE3'),
        'visibility_historical'    => getenv('TABLE_VISIBILITY_HISTORICAL_NODE3') ?: ($_ENV['TABLE_VISIBILITY_HISTORICAL_NODE3'] ?? 'VISIBILITY_NODE3'),
        'forecast_24h'             => getenv('TABLE_FORECAST_NODE3') ?: ($_ENV['TABLE_FORECAST_NODE3'] ?? 'aqi_forecasts_node3_24h'),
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
