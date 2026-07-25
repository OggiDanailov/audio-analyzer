import os
import tempfile
from flask import Flask, request, jsonify
from flask_cors import CORS
from analyzer import analyze_audio, ALLOWED_EXTENSIONS, compute_delta
from suggestions import get_suggestions, get_reference_suggestions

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


@app.route("/compare", methods=["POST"])
def compare():
    for field in ("file", "reference"):
        if field not in request.files:
            return jsonify({"error": f"Missing '{field}' in request."}), 400

    user_file = request.files["file"]
    ref_file  = request.files["reference"]

    for f in (user_file, ref_file):
        if f.filename == "":
            return jsonify({"error": "Empty filename."}), 400
        ext = os.path.splitext(f.filename)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            return jsonify({"error": f"Unsupported format '{ext}'."}), 415

    audio_type = request.form.get("audio_type", "single")
    tmp_user = tmp_ref = None
    try:
        ext_u = os.path.splitext(user_file.filename)[1].lower()
        ext_r = os.path.splitext(ref_file.filename)[1].lower()
        with tempfile.NamedTemporaryFile(suffix=ext_u, delete=False) as f:
            tmp_user = f.name
            user_file.save(tmp_user)
        with tempfile.NamedTemporaryFile(suffix=ext_r, delete=False) as f:
            tmp_ref = f.name
            ref_file.save(tmp_ref)

        user_analysis = analyze_audio(tmp_user)
        ref_analysis  = analyze_audio(tmp_ref)
        delta = compute_delta(user_analysis, ref_analysis)

        suggestions = None
        try:
            suggestions = get_reference_suggestions(user_analysis, ref_analysis, delta, audio_type)
        except Exception:
            pass

        return jsonify({
            "user":        user_analysis,
            "reference":   ref_analysis,
            "delta":       delta,
            "suggestions": suggestions,
        })

    except ValueError as e:
        return jsonify({"error": str(e)}), 422
    except Exception as e:
        return jsonify({"error": f"Comparison failed: {str(e)}"}), 500
    finally:
        for p in (tmp_user, tmp_ref):
            if p and os.path.exists(p):
                os.remove(p)


if __name__ == "__main__":
    app.run(debug=True, port=5000)
