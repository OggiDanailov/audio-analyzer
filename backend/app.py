import os
import tempfile
from flask import Flask, request, jsonify
from flask_cors import CORS
from analyzer import analyze_audio, ALLOWED_EXTENSIONS
from suggestions import get_suggestions

app = Flask(__name__)
CORS(app)

MAX_FILE_MB = 100
app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_MB * 1024 * 1024


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok"})


@app.route("/analyze", methods=["POST"])
def analyze():
    if "file" not in request.files:
        return jsonify({"error": "No file provided. Send a multipart/form-data request with key 'file'."}), 400

    file = request.files["file"]

    if file.filename == "":
        return jsonify({"error": "Empty filename."}), 400

    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        return jsonify({"error": f"Unsupported format '{ext}'. Accepted: {', '.join(ALLOWED_EXTENSIONS)}"}), 415

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            tmp_path = tmp.name
            file.save(tmp_path)

        audio_type = request.form.get('audio_type', 'single')
        result = analyze_audio(tmp_path)
        try:
            result['suggestions'] = get_suggestions(result, audio_type)
        except Exception:
            pass
        return jsonify(result)

    except ValueError as e:
        return jsonify({"error": str(e)}), 422
    except Exception as e:
        return jsonify({"error": f"Analysis failed: {str(e)}"}), 500
    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.remove(tmp_path)


if __name__ == "__main__":
    app.run(debug=True, port=5000)
