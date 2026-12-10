INSERT INTO roles (role_name)
SELECT 'ROLE_USER'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE role_name = 'ROLE_USER');

INSERT INTO roles (role_name)
SELECT 'ROLE_ADMIN'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE role_name = 'ROLE_ADMIN');

INSERT INTO model_versions (
    version,
    model_name,
    model_path,
    sha256_checksum,
    input_shape,
    class_mapping
)
SELECT
    '1.0.0-fer2013',
    'Custom_CNN_Emotion_Recognition',
    'model/emotion_custom_cnn.keras',
    NULL,
    '[48,48,1]',
    '{"0":"angry","1":"disgust","2":"fear","3":"happy","4":"neutral","5":"sad","6":"surprise"}'
WHERE NOT EXISTS (SELECT 1 FROM model_versions WHERE version = '1.0.0-fer2013');

